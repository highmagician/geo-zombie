import { latLngToMeters, normalizeAngleDeg, shortestAngleDiff } from "./geo.js";

/**
 * Pointer, touch, and wheel controls for RadarRenderer:
 * - Single-pointer snap-to-finger angular rotation on the ground plane
 * - Two-finger pinch-to-zoom & mouse wheel zoom
 * - Tap detection with 3D raycasting + ground-plane nearest-POI fallback
 */
export class RadarControls {
  constructor(options = {}) {
    const THREE = options.THREE || globalThis.THREE;
    if (!THREE) {
      throw new Error("RadarControls requires Three.js (pass options.THREE or load global THREE).");
    }
    this.THREE = THREE;

    if (!options.radarRenderer) {
      throw new Error("RadarControls requires options.radarRenderer.");
    }
    this.radar = options.radarRenderer;
    this.canvas = options.canvas || this.radar.canvas;

    this.zoomMin = options.zoomMin ?? 65;
    this.zoomMax = options.zoomMax ?? 340;
    this.tapMaxMovePx = options.tapMaxMovePx ?? 10;
    this.tapMaxDurationMs = options.tapMaxDurationMs ?? 450;
    this.tapFallbackRadiusM = options.tapFallbackRadiusM ?? 15;

    this.getHeading = options.getHeading || (() => 0);
    this.getPois = options.getPois || (() => []);
    this.onRotate = options.onRotate || (() => {});
    this.onZoom = options.onZoom || (() => {});
    this.onTap = options.onTap || (() => {});
    this.onDragStart = options.onDragStart || (() => {});

    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._hitPt = new THREE.Vector3();

    this._activePointers = new Map();
    this._dragAnchorAngleDeg = null;
    this._dragAnchorHeading = 0;
    this._prevPinchDist = null;
    this._tapCandidate = null;
    this._lastTapAt = 0;
    this._lastDragEndedAt = 0;

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerEnd = this._handlePointerEnd.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onClick = this._handleClick.bind(this);

    this.canvas.addEventListener("pointerdown", this._onPointerDown);
    this.canvas.addEventListener("pointermove", this._onPointerMove);
    this.canvas.addEventListener("pointerup", this._onPointerEnd);
    this.canvas.addEventListener("pointercancel", this._onPointerEnd);
    this.canvas.addEventListener("wheel", this._onWheel, { passive: false });
    this.canvas.addEventListener("click", this._onClick);
  }

  _maxZoom() {
    const fit = this.radar.getFitZoom ? this.radar.getFitZoom() : 0;
    return Math.min(640, Math.max(this.zoomMax, fit));
  }

  _getGroundAngleDeg(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this._ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(this._ndc, this.radar.camera);
    const hit = this._raycaster.ray.intersectPlane(this._groundPlane, this._hitPt);
    if (!hit) return null;
    if (Math.hypot(hit.x, hit.z) < 5) return null; // avoid spin deadzone at player origin
    return this.THREE.MathUtils.radToDeg(Math.atan2(hit.x, -hit.z));
  }

  _getPinchDistance() {
    const pts = Array.from(this._activePointers.values());
    if (pts.length < 2) return null;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  _beginSingleFingerDrag(pt) {
    this._dragAnchorAngleDeg = this._getGroundAngleDeg(pt.x, pt.y);
    this._dragAnchorHeading = this.getHeading();
  }

  _handlePointerDown(e) {
    if (this.canvas.setPointerCapture) {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (_) {}
    }
    this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this._activePointers.size === 1) {
      this._prevPinchDist = null;
      this._tapCandidate = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: Date.now(),
        moved: false,
      };
      this._beginSingleFingerDrag({ x: e.clientX, y: e.clientY });
    } else if (this._activePointers.size === 2) {
      if (this._tapCandidate) this._tapCandidate.moved = true;
      this._dragAnchorAngleDeg = null;
      this._prevPinchDist = this._getPinchDistance();
    }
  }

  _handlePointerMove(e) {
    if (!this._activePointers.has(e.pointerId)) return;
    this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (
      this._tapCandidate &&
      this._tapCandidate.id === e.pointerId &&
      !this._tapCandidate.moved
    ) {
      if (
        Math.hypot(
          e.clientX - this._tapCandidate.startX,
          e.clientY - this._tapCandidate.startY
        ) > this.tapMaxMovePx
      ) {
        this._tapCandidate.moved = true;
      }
    }

    if (this._activePointers.size === 2) {
      const currDist = this._getPinchDistance();
      if (currDist && this._prevPinchDist && currDist > 10) {
        const scale = this._prevPinchDist / currDist;
        const nextZoom = Math.max(
          this.zoomMin,
          Math.min(this._maxZoom(), this.radar.zoomDist * scale)
        );
        this.radar.setZoom(nextZoom);
        this.onZoom(nextZoom);
      }
      this._prevPinchDist = currDist;
      return;
    }

    if (this._activePointers.size === 1) {
      if (
        this._tapCandidate &&
        this._tapCandidate.id === e.pointerId &&
        !this._tapCandidate.moved
      ) {
        return;
      }
      const currAng = this._getGroundAngleDeg(e.clientX, e.clientY);
      if (currAng === null) return;
      if (this._dragAnchorAngleDeg === null) {
        this._dragAnchorAngleDeg = currAng;
        this._dragAnchorHeading = this.getHeading();
        return;
      }
      this.onDragStart();
      const deltaDeg = shortestAngleDiff(currAng, this._dragAnchorAngleDeg);
      const nextHeading = normalizeAngleDeg(this._dragAnchorHeading - deltaDeg);
      this.onRotate(nextHeading);
    }
  }

  _handlePointerEnd(e) {
    const wasDrag = Boolean(
      (this._tapCandidate && this._tapCandidate.moved) ||
        this._activePointers.size >= 2
    );

    if (e.type === "pointercancel") {
      this._activePointers.clear();
      this._prevPinchDist = null;
      this._dragAnchorAngleDeg = null;
      this._tapCandidate = null;
      if (wasDrag) this._lastDragEndedAt = Date.now();
      return;
    }

    const isTap =
      this._tapCandidate &&
      this._tapCandidate.id === e.pointerId &&
      !this._tapCandidate.moved &&
      Date.now() - this._tapCandidate.startTime < this.tapMaxDurationMs &&
      e.type === "pointerup";

    this._activePointers.delete(e.pointerId);
    if (this._activePointers.size < 2) {
      this._prevPinchDist = null;
    }
    if (this._activePointers.size === 1) {
      const remaining = Array.from(this._activePointers.values())[0];
      this._beginSingleFingerDrag(remaining);
    } else if (this._activePointers.size === 0) {
      this._dragAnchorAngleDeg = null;
      this._tapCandidate = null;
      if (wasDrag) {
        this._lastDragEndedAt = Date.now();
      }
      if (isTap) {
        this._lastTapAt = Date.now();
        this._handleTap(e.clientX, e.clientY);
      }
    }
  }

  _handleClick(e) {
    const now = Date.now();
    if (now - this._lastTapAt < 300 || now - this._lastDragEndedAt < 300) return;
    this._lastTapAt = now;
    this._handleTap(e.clientX, e.clientY);
  }

  _handleWheel(e) {
    e.preventDefault();
    const step = e.deltaY * 0.16;
    const nextZoom = Math.max(
      this.zoomMin,
      Math.min(this._maxZoom(), this.radar.zoomDist + step)
    );
    this.radar.setZoom(nextZoom);
    this.onZoom(nextZoom);
  }

  _handleTap(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this._ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(this._ndc, this.radar.camera);

    const pois = this.getPois();
    let matchedPoi = null;
    let hitPoiId = null;
    let hitObject = null;

    if (this.radar.clickableTargets.length > 0) {
      const hits = this._raycaster.intersectObjects(
        this.radar.clickableTargets,
        false
      );
      for (const h of hits) {
        const ud = h.object && h.object.userData;
        const pid = ud && (ud.placeId || ud.poiId);
        if (pid) {
          if (!hitPoiId) {
            hitPoiId = pid;
            hitObject = h.object;
          }
          if (pois.length > 0) {
            matchedPoi = pois.find((p) => p.id === pid) || null;
            if (matchedPoi) break;
          }
        }
      }
    }

    const groundHit = this._raycaster.ray.intersectPlane(
      this._groundPlane,
      this._hitPt
    );
    let localPoint = null;
    if (groundHit) {
      localPoint = this.radar.mapContentGroup.worldToLocal(groundHit.clone());
      if (!matchedPoi && pois.length > 0 && this.radar.originCoords) {
        let bestDist = this.tapFallbackRadiusM;
        for (const poi of pois) {
          const p = latLngToMeters(
            poi.lat,
            poi.lng,
            this.radar.originCoords.lat,
            this.radar.originCoords.lng
          );
          const d = Math.hypot(localPoint.x - p.x, localPoint.z - p.z);
          if (d < bestDist) {
            bestDist = d;
            matchedPoi = poi;
          }
        }
      }
    }

    this.onTap({
      clientX,
      clientY,
      poi: matchedPoi,
      hitPoiId,
      hitObject,
      localPoint,
    });
  }

  dispose() {
    this.canvas.removeEventListener("pointerdown", this._onPointerDown);
    this.canvas.removeEventListener("pointermove", this._onPointerMove);
    this.canvas.removeEventListener("pointerup", this._onPointerEnd);
    this.canvas.removeEventListener("pointercancel", this._onPointerEnd);
    this.canvas.removeEventListener("wheel", this._onWheel);
    this.canvas.removeEventListener("click", this._onClick);
    this._activePointers.clear();
  }
}
