import { normalizeAngleDeg, shortestAngleDiff } from "./geo.js";

/**
 * Compass & Gyroscope Orientation Tracker with:
 * - 4-tier sensor priority gating (AbsoluteOrientationSensor > deviceorientationabsolute > webkitCompassHeading > relative)
 * - Quaternion-based heading extraction (with flat-phone fallback)
 * - Slerp + deadband + adaptive gain anti-shake / walking-gait stabilization
 */
export class CompassTracker {
  constructor(options = {}) {
    const THREE = options.THREE || globalThis.THREE;
    if (!THREE) {
      throw new Error("CompassTracker requires Three.js (pass options.THREE or load global THREE).");
    }
    this.THREE = THREE;

    this.active = false;
    this.sensorSource = "none"; // "absolute-sensor" | "absolute" | "webkit" | "relative" | "none"
    this.screenOrientDeg = 0;
    this.compassOffsetDeg = 0;
    this.hasCompassOffset = false;
    this.hasSensorData = false;

    this.heading = normalizeAngleDeg(options.initialHeading ?? 0);
    this.displayHeading = this.heading;

    this.slerpSpeed = options.slerpSpeed ?? 7.5;
    this.deadbandDeg = options.deadbandDeg ?? 1.8;
    this.displayLerpSpeed = options.displayLerpSpeed ?? 10;

    this.targetQuat = new THREE.Quaternion();
    this.currentQuat = new THREE.Quaternion();
    this.rawWorldQuat = new THREE.Quaternion();

    // Reusable temp objects to avoid GC pressure in animation loop
    this._ZEE = new THREE.Vector3(0, 0, 1);
    this._Y_AXIS = new THREE.Vector3(0, 1, 0);
    this._Q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
    this._Q0 = new THREE.Quaternion();
    this._EULER_TMP = new THREE.Euler();
    this._RAW_QUAT_TMP = new THREE.Quaternion();
    this._OFFSET_QUAT_TMP = new THREE.Quaternion();
    this._SENSOR_QUAT_TMP = new THREE.Quaternion();
    this._FORWARD_TMP = new THREE.Vector3();
    this._UP_TMP = new THREE.Vector3();

    this._listenersAttached = false;
    this._absSensor = null;
    this._onDeviceOrientationAbs = (e) => this._handleOrientationEvent(e, true);
    this._onDeviceOrientation = (e) => this._handleOrientationEvent(e, false);

    this.onChange = options.onChange || (() => {});
    this.onStateChange = options.onStateChange || (() => {});
  }

  getScreenOrientationAngle() {
    if (
      typeof window !== "undefined" &&
      window.screen &&
      window.screen.orientation &&
      typeof window.screen.orientation.angle === "number"
    ) {
      return window.screen.orientation.angle;
    }
    if (typeof window !== "undefined" && typeof window.orientation === "number") {
      return window.orientation;
    }
    return 0;
  }

  computeDeviceQuaternion(alphaDeg, betaDeg, gammaDeg, orientDeg, outQuat) {
    const { MathUtils } = this.THREE;
    const alpha = MathUtils.degToRad(alphaDeg || 0);
    const beta = MathUtils.degToRad(betaDeg || 0);
    const gamma = MathUtils.degToRad(gammaDeg || 0);
    const orient = MathUtils.degToRad(orientDeg || 0);

    this._EULER_TMP.set(beta, alpha, -gamma, "YXZ");
    outQuat.setFromEuler(this._EULER_TMP);
    outQuat.multiply(this._Q1);
    outQuat.multiply(this._Q0.setFromAxisAngle(this._ZEE, -orient));
  }

  extractHeadingFromQuat(q) {
    const { MathUtils } = this.THREE;
    this._FORWARD_TMP.set(0, 0, -1).applyQuaternion(q);
    const horizLen = Math.hypot(this._FORWARD_TMP.x, this._FORWARD_TMP.z);
    if (horizLen > 0.28) {
      return normalizeAngleDeg(
        MathUtils.radToDeg(Math.atan2(this._FORWARD_TMP.x, -this._FORWARD_TMP.z))
      );
    }
    // Fallback smoothly to top-of-phone vector when phone is held nearly flat
    this._UP_TMP.set(0, 1, 0).applyQuaternion(q);
    return normalizeAngleDeg(
      MathUtils.radToDeg(Math.atan2(this._UP_TMP.x, -this._UP_TMP.z))
    );
  }

  setHeading(deg, immediate = false) {
    this.heading = normalizeAngleDeg(deg);
    if (immediate) {
      this.displayHeading = this.heading;
    }
    this.onChange(this.heading, this.displayHeading);
  }

  _handleOrientationEvent(event, isAbsoluteEvent) {
    if (!this.active) return;
    if (event.alpha === null && event.beta === null && event.gamma === null) return;
    // Strict sensor source priority: prevent absolute & relative events from fighting!
    if (this.sensorSource === "absolute-sensor") return;
    if (!isAbsoluteEvent && this.sensorSource === "absolute") return;

    this.screenOrientDeg = this.getScreenOrientationAngle();
    this.computeDeviceQuaternion(
      event.alpha,
      event.beta,
      event.gamma,
      this.screenOrientDeg,
      this._RAW_QUAT_TMP
    );

    if (isAbsoluteEvent || event.absolute === true) {
      this.sensorSource = "absolute";
      this.rawWorldQuat.copy(this._RAW_QUAT_TMP);
    } else if (
      typeof event.webkitCompassHeading === "number" &&
      !Number.isNaN(event.webkitCompassHeading)
    ) {
      this.sensorSource = "webkit";
      const localHeading = this.extractHeadingFromQuat(this._RAW_QUAT_TMP);
      const desiredOffset = event.webkitCompassHeading - localHeading;
      if (!this.hasCompassOffset) {
        this.compassOffsetDeg = normalizeAngleDeg(desiredOffset);
        this.hasCompassOffset = true;
      } else {
        const delta = shortestAngleDiff(desiredOffset, this.compassOffsetDeg);
        this.compassOffsetDeg = normalizeAngleDeg(
          this.compassOffsetDeg + delta * 0.15
        );
      }
      this._OFFSET_QUAT_TMP.setFromAxisAngle(
        this._Y_AXIS,
        -this.THREE.MathUtils.degToRad(this.compassOffsetDeg)
      );
      this.rawWorldQuat.copy(this._OFFSET_QUAT_TMP).multiply(this._RAW_QUAT_TMP);
    } else {
      if (this.sensorSource === "none") this.sensorSource = "relative";
      this.rawWorldQuat.copy(this._RAW_QUAT_TMP);
    }

    this.targetQuat.copy(this.rawWorldQuat);
    if (!this.hasSensorData) {
      this.hasSensorData = true;
      this.currentQuat.copy(this.targetQuat);
    }
  }

  _detachListeners() {
    if (this._listenersAttached && typeof window !== "undefined") {
      if ("ondeviceorientationabsolute" in window) {
        window.removeEventListener(
          "deviceorientationabsolute",
          this._onDeviceOrientationAbs,
          true
        );
      }
      window.removeEventListener(
        "deviceorientation",
        this._onDeviceOrientation,
        true
      );
      this._listenersAttached = false;
    }
    if (this._absSensor) {
      try {
        this._absSensor.stop();
      } catch (_) {}
      this._absSensor = null;
    }
  }

  async _tryStartAbsoluteOrientationSensor() {
    if (typeof window === "undefined" || !("AbsoluteOrientationSensor" in window)) {
      return false;
    }
    try {
      if (navigator.permissions && navigator.permissions.query) {
        const results = await Promise.all([
          navigator.permissions.query({ name: "accelerometer" }),
          navigator.permissions.query({ name: "magnetometer" }),
          navigator.permissions.query({ name: "gyroscope" }),
        ]);
        if (results.some((r) => r.state === "denied")) return false;
      }

      const sensor = new AbsoluteOrientationSensor({
        frequency: 30,
        referenceFrame: "device",
      });
      this._absSensor = sensor;

      sensor.addEventListener("reading", () => {
        if (!this.active || !this._absSensor || !this._absSensor.quaternion) return;
        const [qx, qy, qz, qw] = this._absSensor.quaternion;
        this._SENSOR_QUAT_TMP.set(qx, qy, qz, qw);
        this.screenOrientDeg = this.getScreenOrientationAngle();
        const orientRad = this.THREE.MathUtils.degToRad(this.screenOrientDeg || 0);

        this.rawWorldQuat.copy(this._Q1).multiply(this._SENSOR_QUAT_TMP);
        this.rawWorldQuat.multiply(this._Q0.setFromAxisAngle(this._ZEE, -orientRad));
        this.targetQuat.copy(this.rawWorldQuat);

        this.sensorSource = "absolute-sensor";
        if (!this.hasSensorData) {
          this.hasSensorData = true;
          this.currentQuat.copy(this.targetQuat);
        }

        // Detach fallback listeners once hardware AbsoluteOrientationSensor is streaming
        if (this._listenersAttached) {
          if ("ondeviceorientationabsolute" in window) {
            window.removeEventListener(
              "deviceorientationabsolute",
              this._onDeviceOrientationAbs,
              true
            );
          }
          window.removeEventListener(
            "deviceorientation",
            this._onDeviceOrientation,
            true
          );
          this._listenersAttached = false;
        }
      });

      sensor.addEventListener("error", () => {
        this._absSensor = null;
      });
      sensor.start();
      return true;
    } catch (_) {
      this._absSensor = null;
      return false;
    }
  }

  async start() {
    if (this.active) return true;
    if (
      typeof DeviceOrientationEvent !== "undefined" &&
      typeof DeviceOrientationEvent.requestPermission === "function"
    ) {
      const perm = await DeviceOrientationEvent.requestPermission();
      if (perm !== "granted") {
        throw new Error("DeviceOrientation permission denied");
      }
    }

    this.active = true;
    this.sensorSource = "none";
    this.hasSensorData = false;
    this.hasCompassOffset = false;

    this._tryStartAbsoluteOrientationSensor();
    if (!this._listenersAttached && typeof window !== "undefined") {
      this._listenersAttached = true;
      if ("ondeviceorientationabsolute" in window) {
        window.addEventListener(
          "deviceorientationabsolute",
          this._onDeviceOrientationAbs,
          true
        );
      }
      window.addEventListener("deviceorientation", this._onDeviceOrientation, true);
    }

    this.onStateChange(true, this.sensorSource);
    return true;
  }

  stop() {
    if (!this.active && !this._listenersAttached && !this._absSensor) return;
    this.active = false;
    this.sensorSource = "none";
    this.hasSensorData = false;
    this.hasCompassOffset = false;
    this._detachListeners();
    this.onStateChange(false, this.sensorSource);
  }

  /**
   * Step filter & smooth display interpolation. Call once per animation frame.
   * @param {number} dt Delta time in seconds (e.g. clamped <= 0.1)
   * @returns {{ heading: number, displayHeading: number, sensorSource: string }}
   */
  update(dt) {
    if (this.active && this.hasSensorData) {
      // Gentle slerp attenuates rapid hand-shake micro-vibrations before heading extraction
      const slerpAlpha = 1 - Math.exp(-this.slerpSpeed * dt);
      this.currentQuat.slerp(this.targetQuat, slerpAlpha);
      const sensorHeading = this.extractHeadingFromQuat(this.currentQuat);

      const err = shortestAngleDiff(sensorHeading, this.heading);
      const absErr = Math.abs(err);

      // Deadband ignores micro-tremor; adaptive gain dampens walking sway while keeping real turns snappy
      if (absErr >= this.deadbandDeg) {
        let gain;
        if (absErr < 8) {
          gain = 0.055;
        } else {
          const turnT = Math.min(1, (absErr - 8) / 32);
          gain = 0.08 + turnT * 0.2;
        }
        this.heading = normalizeAngleDeg(this.heading + err * gain);
        this.onChange(this.heading, this.displayHeading);
      }
    }

    const diff = shortestAngleDiff(this.heading, this.displayHeading);
    const headingLerp = 1 - Math.exp(-this.displayLerpSpeed * dt);
    this.displayHeading = normalizeAngleDeg(this.displayHeading + diff * headingLerp);

    return {
      heading: this.heading,
      displayHeading: this.displayHeading,
      sensorSource: this.sensorSource,
    };
  }

  dispose() {
    this.stop();
  }
}
