import type { LatLng, RouteStep, SafetyFactor, SafetyResult } from '../../types';
import { DEFAULT_SAFETY_CONFIG, type SafetyConfig } from './config';
import { classifyRoad, roadScore } from './roadType';

export interface ScoringInput {
  path: LatLng[];
  steps: Pick<RouteStep, 'distanceM' | 'roadName' | 'maneuver'>[];
  distanceM: number;
  when: Date;
  /** 0 (safe) to 1 (risky) from a CrimeDataSource. */
  crimeRisk: number;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const pct = (n: number) => Math.round(clamp01(n) * 100);

const TURN_MANEUVER = /turn|roundabout|uturn|fork|ramp|merge/i;

/** Distance-weighted average road score, plus the share of each class. */
export function roadTypeScore(steps: ScoringInput['steps'], config: SafetyConfig) {
  let weighted = 0;
  let total = 0;
  const shares: Record<string, number> = {};
  for (const s of steps) {
    const w = Math.max(s.distanceM, 0);
    weighted += roadScore(s.roadName, config) * w;
    total += w;
    const cls = classifyRoad(s.roadName);
    shares[cls] = (shares[cls] ?? 0) + w;
  }
  const score = total > 0 ? weighted / total : config.roadScores.unknown;
  return { score, shares, total };
}

/** 1 in full daylight, fading to nightFloor in darkness. */
export function daylightFactor(when: Date, config: SafetyConfig): number {
  const { sunriseHour, sunsetHour, twilightHours, nightFloor } = config.lighting;
  const h = when.getHours() + when.getMinutes() / 60;
  const ramp = (x: number) => nightFloor + (1 - nightFloor) * clamp01(x);
  if (h < sunriseHour) return ramp(1 - (sunriseHour - h) / twilightHours);
  if (h > sunsetHour) return ramp(1 - (h - sunsetHour) / twilightHours);
  return 1;
}

export function countTurns(steps: ScoringInput['steps']): number {
  const hasManeuvers = steps.some((s) => s.maneuver);
  if (!hasManeuvers) return Math.max(0, steps.length - 1);
  return steps.filter((s) => s.maneuver && TURN_MANEUVER.test(s.maneuver)).length;
}

export function scoreRoute(
  input: ScoringInput,
  config: SafetyConfig = DEFAULT_SAFETY_CONFIG,
): SafetyResult {
  const road = roadTypeScore(input.steps, config);

  const day = daylightFactor(input.when, config);
  const litProbability = road.score * config.lighting.litRoadFactor;
  const lighting = day + (1 - day) * litProbability;

  const crime = 1 - clamp01(input.crimeRisk);

  const turns = countTurns(input.steps);
  const km = Math.max(input.distanceM / 1000, 0.1);
  const turnsPerKm = turns / km;
  const complexity = 1 - clamp01(turnsPerKm / config.complexity.turnsPerKmForZero);

  const w = config.weights;
  const weightSum = w.roadType + w.lighting + w.crime + w.complexity || 1;

  const darkness = day < 1 ? `${Math.round((1 - day) * 100)}% darker than daylight` : 'daylight';
  const mainShare = road.total
    ? Math.round(
        (((road.shares.highway ?? 0) + (road.shares.main ?? 0)) / road.total) * 100,
      )
    : 0;

  const raw: Omit<SafetyFactor, 'points'>[] = [
    {
      key: 'roadType',
      label: 'Road type',
      score: pct(road.score),
      weight: w.roadType / weightSum,
      detail: `${mainShare}% of the route is on highways or main roads; small side streets lower the score.`,
    },
    {
      key: 'lighting',
      label: 'Lighting & time of day',
      score: pct(lighting),
      weight: w.lighting / weightSum,
      detail: `Travel time is ${darkness}${day < 1 ? '; larger roads are assumed to be better lit' : ''}.`,
    },
    {
      key: 'crime',
      label: 'Incident data',
      score: pct(crime),
      weight: w.crime / weightSum,
      detail: `Estimated incident risk along the route is ${pct(input.crimeRisk)}% (lower is better).`,
    },
    {
      key: 'complexity',
      label: 'Route complexity',
      score: pct(complexity),
      weight: w.complexity / weightSum,
      detail: `${turns} turn${turns === 1 ? '' : 's'} over ${(input.distanceM / 1000).toFixed(1)} km (${turnsPerKm.toFixed(1)} per km); fewer turns are simpler to follow.`,
    },
  ];

  const factors: SafetyFactor[] = raw.map((f) => ({ ...f, points: f.score * f.weight }));
  const total = Math.round(factors.reduce((sum, f) => sum + f.points, 0));
  const label =
    total >= config.labels.safer ? 'Safer' : total >= config.labels.moderate ? 'Moderate' : 'Use caution';

  return { total, label, factors };
}
