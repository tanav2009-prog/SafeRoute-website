import { describe, expect, it } from 'vitest';
import type { LatLng, RouteStep } from '../types';
import { haversine, projectOnPolyline } from './geo';
import { advanceStep } from './navigation';
import { evaluateOffRoute, initialOffRouteState, type OffRouteState } from './offRoute';

// Straight line heading east along latitude 40, ~1.1 km long
const route: LatLng[] = [
  { lat: 40, lng: -74.0 },
  { lat: 40, lng: -73.995 },
  { lat: 40, lng: -73.99 },
];
// 0.001 deg lat ~ 111 m
const onRoute = { lat: 40.00005, lng: -73.996, accuracy: 10 };
const farOff = { lat: 40.002, lng: -73.996, accuracy: 10 };

describe('geo', () => {
  it('haversine is roughly right', () => {
    expect(haversine({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeGreaterThan(111000);
    expect(haversine({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeLessThan(111400);
  });
  it('projects onto the polyline', () => {
    const p = projectOnPolyline({ lat: 40.001, lng: -73.9975 }, route);
    expect(p.segmentIndex).toBe(0);
    expect(p.distanceM).toBeGreaterThan(105);
    expect(p.distanceM).toBeLessThan(117);
  });
});

describe('evaluateOffRoute', () => {
  it('stays on-route near the line', () => {
    const r = evaluateOffRoute(initialOffRouteState, onRoute, route);
    expect(r.offRoute).toBe(false);
    expect(r.state.consecutive).toBe(0);
  });

  it('requires consecutive off-route fixes before triggering', () => {
    let state: OffRouteState = initialOffRouteState;
    const results = [1, 2, 3].map(() => {
      const r = evaluateOffRoute(state, farOff, route);
      state = r.state;
      return r.offRoute;
    });
    expect(results).toEqual([false, false, true]);
  });

  it('resets the counter when back on route', () => {
    const a = evaluateOffRoute(initialOffRouteState, farOff, route);
    const b = evaluateOffRoute(a.state, onRoute, route);
    expect(b.state.consecutive).toBe(0);
  });

  it('widens the threshold for inaccurate fixes', () => {
    // ~111 m off but accuracy 90 m -> threshold 90 still exceeded; accuracy 100 -> within
    const pos = { lat: 40.001, lng: -73.996 };
    expect(evaluateOffRoute(initialOffRouteState, { ...pos, accuracy: 20 }, route, { consecutiveHits: 1 }).offRoute).toBe(true);
    expect(evaluateOffRoute(initialOffRouteState, { ...pos, accuracy: 100 }, route, { consecutiveHits: 1 }).offRoute).toBe(true);
    expect(evaluateOffRoute(initialOffRouteState, { ...pos, accuracy: 120 }, route, { consecutiveHits: 1 }).ignored).toBe(true);
    expect(
      evaluateOffRoute(initialOffRouteState, { ...pos, accuracy: 100 }, route, { consecutiveHits: 1, maxAccuracyM: 200, baseThresholdM: 150 }).offRoute,
    ).toBe(false);
  });

  it('ignores readings with no usable route', () => {
    expect(evaluateOffRoute(initialOffRouteState, farOff, []).ignored).toBe(true);
  });
});

describe('advanceStep', () => {
  const mk = (a: LatLng, b: LatLng): RouteStep => ({
    instruction: 'x',
    distanceM: haversine(a, b),
    durationS: 10,
    path: [a, b],
  });
  const steps = [mk(route[0], route[1]), mk(route[1], route[2])];

  it('stays on the first step early in the route', () => {
    const r = advanceStep(steps, 0, { lat: 40, lng: -73.998 });
    expect(r.index).toBe(0);
    expect(r.distanceToManeuverM).toBeGreaterThan(100);
  });

  it('advances past a maneuver point and never goes backwards', () => {
    const r = advanceStep(steps, 0, { lat: 40, lng: -73.9945 });
    expect(r.index).toBe(1);
    expect(advanceStep(steps, 1, { lat: 40, lng: -73.998 }).index).toBe(1);
  });

  it('detects arrival', () => {
    const r = advanceStep(steps, 1, { lat: 40.00005, lng: -73.99 });
    expect(r.arrived).toBe(true);
  });
});
