import type { LatLng } from '../types';
import { projectOnPolyline } from './geo';

export interface OffRouteOptions {
  /** Minimum distance from the route before a reading counts as off-route. */
  baseThresholdM: number;
  /** Readings less accurate than this are ignored entirely. */
  maxAccuracyM: number;
  /** Consecutive off-route readings required before declaring off-route (debounce). */
  consecutiveHits: number;
}

export const DEFAULT_OFF_ROUTE: OffRouteOptions = {
  baseThresholdM: 40,
  maxAccuracyM: 100,
  consecutiveHits: 3,
};

export interface OffRouteState {
  consecutive: number;
}

export interface OffRouteResult {
  state: OffRouteState;
  offRoute: boolean;
  distanceM: number;
  thresholdM: number;
  /** True when the reading was skipped (poor accuracy or no usable route). */
  ignored: boolean;
}

export const initialOffRouteState: OffRouteState = { consecutive: 0 };

/**
 * Pure reducer: feed it each position fix. The threshold grows with GPS
 * accuracy so noisy fixes do not trigger false reroutes, and several
 * consecutive fixes are required before reporting off-route.
 */
export function evaluateOffRoute(
  state: OffRouteState,
  position: LatLng & { accuracy?: number },
  path: LatLng[],
  options: Partial<OffRouteOptions> = {},
): OffRouteResult {
  const opts = { ...DEFAULT_OFF_ROUTE, ...options };
  const accuracy = position.accuracy ?? 0;
  const thresholdM = Math.max(opts.baseThresholdM, accuracy);

  if (path.length < 2 || accuracy > opts.maxAccuracyM) {
    return { state, offRoute: false, distanceM: NaN, thresholdM, ignored: true };
  }

  const { distanceM } = projectOnPolyline(position, path);
  const consecutive = distanceM > thresholdM ? state.consecutive + 1 : 0;
  return {
    state: { consecutive },
    offRoute: consecutive >= opts.consecutiveHits,
    distanceM,
    thresholdM,
    ignored: false,
  };
}
