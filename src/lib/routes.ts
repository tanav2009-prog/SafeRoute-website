import type { Strategy } from '../types';

export interface Rankable {
  durationS: number;
  safety: { total: number };
}

export const STRATEGY_LABELS: Record<Strategy, string> = {
  fastest: 'Fastest',
  safest: 'Safest',
  balanced: 'Balanced',
};

/** Balanced = equal parts normalised safety and normalised speed. */
export function balancedScore<T extends Rankable>(route: T, all: T[]): number {
  const durations = all.map((r) => r.durationS);
  const min = Math.min(...durations);
  const max = Math.max(...durations);
  const speed = max === min ? 1 : 1 - (route.durationS - min) / (max - min);
  return 0.5 * (route.safety.total / 100) + 0.5 * speed;
}

/** Index of the best route for a strategy. Ties go to the faster route. */
export function pickRouteIndex<T extends Rankable>(routes: T[], strategy: Strategy): number {
  if (routes.length === 0) return -1;
  const key = (r: T): number =>
    strategy === 'fastest'
      ? -r.durationS
      : strategy === 'safest'
        ? r.safety.total
        : balancedScore(r, routes);
  let best = 0;
  for (let i = 1; i < routes.length; i++) {
    const a = key(routes[i]);
    const b = key(routes[best]);
    if (a > b || (a === b && routes[i].durationS < routes[best].durationS)) best = i;
  }
  return best;
}
