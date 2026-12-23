import type { LatLng, RouteStep } from '../types';
import { haversine, pathLength, projectOnPolyline } from './geo';

export interface StepProgress {
  index: number;
  /** Metres left until the current step's maneuver. */
  distanceToManeuverM: number;
  arrived: boolean;
}

export const ARRIVAL_RADIUS_M = 25;
const LOOKAHEAD_STEPS = 3;

/**
 * Advances the current step as the user moves. Only looks at the current
 * step and the next few, and never moves backwards, so GPS jitter or a
 * route that doubles back cannot make the instructions jump around.
 */
export function advanceStep(
  steps: RouteStep[],
  currentIndex: number,
  position: LatLng,
): StepProgress {
  if (steps.length === 0) return { index: 0, distanceToManeuverM: 0, arrived: false };

  const start = Math.min(Math.max(currentIndex, 0), steps.length - 1);
  const end = Math.min(start + LOOKAHEAD_STEPS, steps.length - 1);

  let bestIndex = start;
  let bestDistance = Infinity;
  for (let i = start; i <= end; i++) {
    const { distanceM } = projectOnPolyline(position, steps[i].path);
    // <= so that at a junction (shared endpoint) the later step wins
    if (distanceM <= bestDistance) {
      bestDistance = distanceM;
      bestIndex = i;
    }
  }

  const step = steps[bestIndex];
  const { alongM } = projectOnPolyline(position, step.path);
  const distanceToManeuverM = Math.max(0, pathLength(step.path) - alongM);

  const lastPath = steps[steps.length - 1].path;
  const destination = lastPath[lastPath.length - 1];
  const arrived =
    bestIndex === steps.length - 1 &&
    destination !== undefined &&
    haversine(position, destination) <= ARRIVAL_RADIUS_M;

  return { index: bestIndex, distanceToManeuverM, arrived };
}
