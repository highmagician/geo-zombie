import { haversineMeters, metersToLatLng } from "./geo.js";

/**
 * LocalStorage-backed GPS snapshot cache (default 5-minute interval).
 * Allows instant map positioning on startup before a live GPS fix arrives.
 */
export class GpsSnapshotCache {
  constructor(options = {}) {
    this.storageKey = options.storageKey || "geo_zombie_gps_snapshot_v1";
    this.intervalMs = options.intervalMs ?? 5 * 60 * 1000;
    this.maxAccuracyM = options.maxAccuracyM ?? 65;
  }

  load() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.lat === "number" &&
        Number.isFinite(parsed.lat) &&
        typeof parsed.lon === "number" &&
        Number.isFinite(parsed.lon) &&
        parsed.lat >= -90 &&
        parsed.lat <= 90 &&
        parsed.lon >= -180 &&
        parsed.lon <= 180
      ) {
        return {
          lat: parsed.lat,
          lng: parsed.lon,
          lon: parsed.lon,
          accuracy:
            typeof parsed.accuracy === "number" && Number.isFinite(parsed.accuracy)
              ? parsed.accuracy
              : 20,
          ts:
            typeof parsed.ts === "number" && Number.isFinite(parsed.ts)
              ? parsed.ts
              : Date.now(),
        };
      }
    } catch (_) {}
    return null;
  }

  save(lat, lng, accuracy = 20, force = false) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
    if (accuracy > this.maxAccuracyM) return false;
    const now = Date.now();
    const prev = this.load();
    if (!force && prev && now - prev.ts < this.intervalMs) {
      return false;
    }
    try {
      localStorage.setItem(
        this.storageKey,
        JSON.stringify({
          lat,
          lon: lng,
          accuracy: Math.round(accuracy),
          ts: now,
        })
      );
      return true;
    } catch (_) {
      return false;
    }
  }

  clear() {
    try {
      localStorage.removeItem(this.storageKey);
    } catch (_) {}
  }
}

/**
 * 2D Kalman Filter + Accuracy-Weighted Calibration + Stationary Anti-Jitter Lock.
 * Filters GPS drift while standing still and rejects single-spike multipath outliers.
 */
export class GpsCalibrator {
  constructor(options = {}) {
    this.maxNoiseAccuracyM = options.maxNoiseAccuracyM ?? 45;
    this.reset();
  }

  reset() {
    this.initialized = false;
    this.lat = 0;
    this.lon = 0;
    this.variance = 100; // meters^2
    this.lastTs = 0;
    this.anchorLat = 0;
    this.anchorLon = 0;
    this.anchorAcc = 50;
    this.locked = true;
    this.moveStreak = 0;
    this.stillSince = 0;
    this.outlierCandidate = null;
    this.samplesCount = 0;
  }

  _distMeters(lat1, lon1, lat2, lon2) {
    const dLat = (lat2 - lat1) * 111320;
    const dLon =
      (lon2 - lon1) * 111320 * Math.cos((((lat1 + lat2) * 0.5) * Math.PI) / 180);
    return Math.hypot(dLat, dLon);
  }

  process(coords, timestamp) {
    const rawLat = coords.latitude;
    const rawLon = coords.longitude;
    const acc = Math.max(
      3,
      Number.isFinite(coords.accuracy) ? coords.accuracy : 25
    );
    const speed =
      typeof coords.speed === "number" &&
      Number.isFinite(coords.speed) &&
      coords.speed >= 0
        ? coords.speed
        : null;
    const ts = timestamp || Date.now();

    if (!this.initialized) {
      this.initialized = true;
      this.lat = rawLat;
      this.lon = rawLon;
      this.variance = acc * acc;
      this.lastTs = ts;
      this.anchorLat = rawLat;
      this.anchorLon = rawLon;
      this.anchorAcc = acc;
      this.locked = true;
      this.stillSince = ts;
      this.samplesCount = 1;
      return {
        lat: this.anchorLat,
        lng: this.anchorLon,
        lon: this.anchorLon,
        accuracy: acc,
        moved: true,
        refined: false,
        locked: true,
        calibrated: false,
      };
    }

    // Ignore very noisy fixes once initialized
    if (acc > this.maxNoiseAccuracyM) {
      return {
        lat: this.anchorLat,
        lng: this.anchorLon,
        lon: this.anchorLon,
        accuracy: this.anchorAcc,
        moved: false,
        refined: false,
        locked: this.locked,
        calibrated: this.samplesCount >= 3,
      };
    }

    const dtSec = Math.max(0.2, Math.min(30, (ts - this.lastTs) / 1000));
    const jumpDist = this._distMeters(this.lat, this.lon, rawLat, rawLon);
    const impliedSpeed = jumpDist / dtSec;

    // Single-spike multipath outlier rejection (require 2 agreeing readings for huge sudden jumps)
    if (jumpDist > 18 && impliedSpeed > 12 && acc > 10) {
      if (
        this.outlierCandidate &&
        this._distMeters(
          this.outlierCandidate.lat,
          this.outlierCandidate.lon,
          rawLat,
          rawLon
        ) < 12
      ) {
        this.outlierCandidate = null;
      } else {
        this.outlierCandidate = { lat: rawLat, lon: rawLon, ts };
        return {
          lat: this.anchorLat,
          lng: this.anchorLon,
          lon: this.anchorLon,
          accuracy: this.anchorAcc,
          moved: false,
          refined: false,
          locked: this.locked,
          calibrated: this.samplesCount >= 3,
        };
      }
    } else {
      this.outlierCandidate = null;
    }

    // Kalman predict step: adaptive process noise (tight when still, responsive when walking)
    const rawDistFromAnchor = this._distMeters(
      this.anchorLat,
      this.anchorLon,
      rawLat,
      rawLon
    );
    const likelyMoving =
      !this.locked ||
      (speed !== null && speed >= 0.8) ||
      rawDistFromAnchor >= Math.max(4.5, acc * 0.55);
    const qSpeed = likelyMoving ? 3.0 : 0.18;
    this.variance =
      Math.max(likelyMoving ? 25 : 3.5, this.variance) +
      dtSec * qSpeed * qSpeed;

    // Kalman update step weighted by reported accuracy^2
    const measVar = acc * acc;
    const K = this.variance / (this.variance + measVar);
    this.lat += K * (rawLat - this.lat);
    this.lon += K * (rawLon - this.lon);
    this.variance = (1 - K) * this.variance;
    this.lastTs = ts;
    this.samplesCount++;

    const distFromAnchor = this._distMeters(
      this.anchorLat,
      this.anchorLon,
      this.lat,
      this.lon
    );
    const deadband = Math.max(3.0, Math.min(9.5, acc * 0.45));

    if (this.locked) {
      const speedSaysStill = speed !== null && speed < 0.35;
      const speedSaysMoving = speed !== null && speed >= 0.85;

      const clearMove =
        distFromAnchor >= Math.max(deadband * 1.95, 11.5) ||
        (speedSaysMoving && distFromAnchor >= 2.5);

      if (clearMove) {
        this.locked = false;
        this.moveStreak = 0;
        this.anchorLat = this.lat;
        this.anchorLon = this.lon;
        this.anchorAcc = acc;
        return {
          lat: this.lat,
          lng: this.lon,
          lon: this.lon,
          accuracy: acc,
          moved: true,
          refined: false,
          locked: false,
          calibrated: this.samplesCount >= 3,
        };
      }

      if (!speedSaysStill && distFromAnchor >= deadband * 1.25) {
        this.moveStreak++;
        if (this.moveStreak >= 3) {
          this.locked = false;
          this.moveStreak = 0;
          this.anchorLat = this.lat;
          this.anchorLon = this.lon;
          this.anchorAcc = acc;
          return {
            lat: this.lat,
            lng: this.lon,
            lon: this.lon,
            accuracy: acc,
            moved: true,
            refined: false,
            locked: false,
            calibrated: this.samplesCount >= 3,
          };
        }
      } else {
        this.moveStreak = 0;
        if (acc <= this.anchorAcc + 2 && distFromAnchor < deadband) {
          const refineAlpha = this.samplesCount <= 5 ? 0.2 : 0.05;
          this.anchorLat += (this.lat - this.anchorLat) * refineAlpha;
          this.anchorLon += (this.lon - this.anchorLon) * refineAlpha;
          this.anchorAcc = Math.min(this.anchorAcc, acc);
          return {
            lat: this.anchorLat,
            lng: this.anchorLon,
            lon: this.anchorLon,
            accuracy: this.anchorAcc,
            moved: false,
            refined: true,
            locked: true,
            calibrated: this.samplesCount >= 3,
          };
        }
      }

      return {
        lat: this.anchorLat,
        lng: this.anchorLon,
        lon: this.anchorLon,
        accuracy: this.anchorAcc,
        moved: false,
        refined: false,
        locked: true,
        calibrated: this.samplesCount >= 3,
      };
    } else {
      if (distFromAnchor < 0.75 || (speed !== null && speed < 0.3)) {
        if (!this.stillSince) this.stillSince = ts;
        if (ts - this.stillSince >= 3500) {
          this.locked = true;
          this.anchorLat = this.lat;
          this.anchorLon = this.lon;
          this.anchorAcc = acc;
          this.moveStreak = 0;
          return {
            lat: this.anchorLat,
            lng: this.anchorLon,
            lon: this.anchorLon,
            accuracy: acc,
            moved: false,
            refined: false,
            locked: true,
            calibrated: true,
          };
        }
      } else {
        this.stillSince = 0;
      }

      const movedEnough = distFromAnchor >= 0.9;
      if (movedEnough) {
        this.anchorLat = this.lat;
        this.anchorLon = this.lon;
        this.anchorAcc = acc;
      }
      return {
        lat: this.lat,
        lng: this.lon,
        lon: this.lon,
        accuracy: acc,
        moved: movedEnough,
        refined: false,
        locked: false,
        calibrated: true,
      };
    }
  }
}

/**
 * High-level GPS tracker combining:
 * - Real Geolocation API + GpsCalibrator (Kalman + anti-jitter)
 * - 5-minute GpsSnapshotCache + silent background recorder
 * - Mock GPS mode for desktop/indoor testing
 */
export class GpsTracker {
  constructor(options = {}) {
    this.defaultCoords = options.defaultCoords || { lat: 13.744, lng: 100.4805 };
    this.mode = options.mode || "mock"; // "real" | "mock"
    this.snapshotCache =
      options.snapshotCache || new GpsSnapshotCache(options.snapshotOptions);
    this.calibrator = new GpsCalibrator(options.calibratorOptions);

    const snap = this.snapshotCache.load();
    this.lat =
      typeof options.initialLat === "number"
        ? options.initialLat
        : snap
        ? snap.lat
        : this.defaultCoords.lat;
    this.lng =
      typeof options.initialLng === "number"
        ? options.initialLng
        : snap
        ? snap.lng
        : this.defaultCoords.lng;

    this.watchId = null;
    this.silentTimer = null;
    this._visibilityHandler = null;

    this.onPosition = options.onPosition || (() => {});
    this.onStatus = options.onStatus || (() => {});
    this.onError = options.onError || (() => {});
  }

  getPosition() {
    return { lat: this.lat, lng: this.lng };
  }

  setMode(mode) {
    if (mode === "real") {
      this.mode = "real";
      this.startReal();
    } else {
      this.mode = "mock";
      this.stopReal();
      this.onStatus("MOCK READY");
    }
  }

  setMockPosition(lat, lng) {
    if (this.mode !== "mock") {
      this.mode = "mock";
      this.stopReal();
    }
    this.lat = lat;
    this.lng = lng;
    this.onPosition({
      lat,
      lng,
      accuracy: 1,
      moved: true,
      refined: false,
      locked: false,
      calibrated: true,
      isInitial: false,
      source: "mock",
    });
  }

  moveMockMeters(dxEastM, dzSouthM) {
    const next = metersToLatLng(dxEastM, dzSouthM, this.lat, this.lng);
    this.setMockPosition(next.lat, next.lng);
    this.onStatus("MOCK MOVED");
    return next;
  }

  startReal() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      this.mode = "mock";
      const err = new Error("Geolocation API is not supported in this browser.");
      this.onError(err);
      return false;
    }

    this.stopReal();
    this.calibrator.reset();
    this.mode = "real";

    let hasInitialFix = false;
    let restoredFromSnapshot = false;

    const savedSnap = this.snapshotCache.load();
    if (savedSnap) {
      const distFromSnap = haversineMeters(
        this.lat,
        this.lng,
        savedSnap.lat,
        savedSnap.lng
      );
      restoredFromSnapshot = true;
      if (distFromSnap > 15) {
        this.lat = savedSnap.lat;
        this.lng = savedSnap.lng;
        this.onPosition({
          lat: this.lat,
          lng: this.lng,
          accuracy: savedSnap.accuracy,
          moved: true,
          refined: false,
          locked: true,
          calibrated: false,
          isInitial: true,
          source: "snapshot",
        });
      }
      this.onStatus(`SNAPSHOT ±${savedSnap.accuracy}m • CALIBRATING...`);
    } else {
      this.onStatus("ACQUIRING & CALIBRATING GPS...");
    }

    const handlePos = (pos) => {
      const fix = this.calibrator.process(pos.coords, pos.timestamp);

      if (!hasInitialFix) {
        hasInitialFix = true;
        this.snapshotCache.save(fix.lat, fix.lng, fix.accuracy, true);
        this.startSilentRecorder(true);
        this.lat = fix.lat;
        this.lng = fix.lng;
        this.onStatus(`±${Math.round(fix.accuracy)}m • CALIBRATED`);
        this.onPosition({
          ...fix,
          isInitial: true,
          restoredFromSnapshot,
          source: "gps",
        });
        return;
      }

      this.snapshotCache.save(fix.lat, fix.lng, fix.accuracy, false);

      if (!fix.moved) {
        if (fix.refined) {
          this.lat = fix.lat;
          this.lng = fix.lng;
          this.onPosition({ ...fix, isInitial: false, source: "gps" });
        }
        if (fix.locked) {
          this.onStatus(`±${Math.round(fix.accuracy)}m • LOCKED`);
        }
        return;
      }

      this.lat = fix.lat;
      this.lng = fix.lng;
      this.onStatus(`±${Math.round(fix.accuracy)}m • MOVING`);
      this.onPosition({ ...fix, isInitial: false, source: "gps" });
    };

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!hasInitialFix) handlePos(pos);
      },
      () => {},
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 3000 }
    );

    this.watchId = navigator.geolocation.watchPosition(
      handlePos,
      (err) => {
        if (!hasInitialFix) {
          this.stopReal();
          if (restoredFromSnapshot) {
            this.onStatus("USING SNAPSHOT (LIVE GPS UNAVAILABLE)");
          } else {
            this.onStatus(`GPS ERR (${err.code})`);
          }
          this.onError(err);
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );

    return true;
  }

  stopReal() {
    if (
      this.watchId !== null &&
      typeof navigator !== "undefined" &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    this.calibrator.reset();
  }

  _pollSilentGps() {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden")
      return;
    if (this.watchId !== null) return;
    const prev = this.snapshotCache.load();
    if (prev && Date.now() - prev.ts < this.snapshotCache.intervalMs - 5000) {
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        if (accuracy <= this.snapshotCache.maxAccuracyM) {
          this.snapshotCache.save(latitude, longitude, accuracy, true);
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 12000 }
    );
  }

  async startSilentRecorder(permissionKnownGranted = false) {
    if (
      typeof navigator === "undefined" ||
      !navigator.geolocation ||
      this.silentTimer !== null
    ) {
      return;
    }
    if (!permissionKnownGranted) {
      if (!navigator.permissions || !navigator.permissions.query) return;
      try {
        const perm = await navigator.permissions.query({ name: "geolocation" });
        if (perm.state !== "granted") return;
      } catch (_) {
        return;
      }
    }
    this._pollSilentGps();
    this.silentTimer = setInterval(
      () => this._pollSilentGps(),
      this.snapshotCache.intervalMs
    );
    if (typeof document !== "undefined" && !this._visibilityHandler) {
      this._visibilityHandler = () => {
        if (document.visibilityState === "visible") this._pollSilentGps();
      };
      document.addEventListener("visibilitychange", this._visibilityHandler);
    }
  }

  dispose() {
    this.stopReal();
    if (this.silentTimer !== null) {
      clearInterval(this.silentTimer);
      this.silentTimer = null;
    }
    if (this._visibilityHandler && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._visibilityHandler);
      this._visibilityHandler = null;
    }
  }
}
