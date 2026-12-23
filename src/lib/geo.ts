import type { LatLng } from '../types';

const EARTH_RADIUS_M = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing from a to b in degrees (0-360). */
export function bearing(a: LatLng, b: LatLng): number {
  const dLng = rad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(rad(b.lat));
  const x =
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(dLng);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export function pathLength(path: LatLng[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += haversine(path[i - 1], path[i]);
  return total;
}

export interface PolylineProjection {
  /** Distance in metres from the point to the closest spot on the polyline. */
  distanceM: number;
  segmentIndex: number;
  /** Distance in metres from the start of the polyline to the closest spot. */
  alongM: number;
}

/** Distance from p to segment a-b using a local equirectangular projection. */
function projectOnSegment(p: LatLng, a: LatLng, b: LatLng) {
  const kx = EARTH_RADIUS_M * Math.cos(rad(p.lat));
  const ky = EARTH_RADIUS_M;
  const ax = rad(a.lng - p.lng) * kx;
  const ay = rad(a.lat - p.lat) * ky;
  const bx = rad(b.lng - p.lng) * kx;
  const by = rad(b.lat - p.lat) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  return { distanceM: Math.hypot(ax + t * dx, ay + t * dy), t };
}

export function projectOnPolyline(p: LatLng, path: LatLng[]): PolylineProjection {
  if (path.length === 0) return { distanceM: Infinity, segmentIndex: 0, alongM: 0 };
  if (path.length === 1) {
    return { distanceM: haversine(p, path[0]), segmentIndex: 0, alongM: 0 };
  }
  let best = { distanceM: Infinity, segmentIndex: 0, alongM: 0 };
  let cumulative = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const segLen = haversine(path[i], path[i + 1]);
    const { distanceM, t } = projectOnSegment(p, path[i], path[i + 1]);
    if (distanceM < best.distanceM) {
      best = { distanceM, segmentIndex: i, alongM: cumulative + t * segLen };
    }
    cumulative += segLen;
  }
  return best;
}

/** Returns points roughly every intervalM metres along the path (always includes the ends). */
export function samplePath(path: LatLng[], intervalM: number, maxPoints = 200): LatLng[] {
  if (path.length < 2) return [...path];
  const total = pathLength(path);
  const step = Math.max(intervalM, total / maxPoints);
  const out: LatLng[] = [path[0]];
  let nextAt = step;
  let cumulative = 0;
  for (let i = 1; i < path.length; i++) {
    const segLen = haversine(path[i - 1], path[i]);
    while (segLen > 0 && cumulative + segLen >= nextAt) {
      const t = (nextAt - cumulative) / segLen;
      out.push({
        lat: path[i - 1].lat + (path[i].lat - path[i - 1].lat) * t,
        lng: path[i - 1].lng + (path[i].lng - path[i - 1].lng) * t,
      });
      nextAt += step;
    }
    cumulative += segLen;
  }
  out.push(path[path.length - 1]);
  return out;
}
