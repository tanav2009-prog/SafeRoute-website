import { describe, expect, it } from 'vitest';
import type { LatLng } from '../../types';
import { DEFAULT_SAFETY_CONFIG, mergeSafetyConfig } from './config';
import { MockCrimeDataSource } from './crimeSource';
import { classifyRoad, extractRoadName } from './roadType';
import { countTurns, daylightFactor, scoreRoute, type ScoringInput } from './scoring';
import { pickRouteIndex } from '../routes';

const noon = new Date(2025, 5, 1, 12, 0);
const night = new Date(2025, 5, 1, 2, 0);

function input(overrides: Partial<ScoringInput> = {}): ScoringInput {
  return {
    path: [],
    steps: [{ distanceM: 5000, roadName: 'I-95 N', maneuver: undefined }],
    distanceM: 5000,
    when: noon,
    crimeRisk: 0.2,
    ...overrides,
  };
}

describe('road classification', () => {
  it('classifies road names', () => {
    expect(classifyRoad('I-95 N')).toBe('highway');
    expect(classifyRoad('Sunset Blvd')).toBe('main');
    expect(classifyRoad('Oak Ln')).toBe('local');
    expect(classifyRoad('Elm St')).toBe('street');
    expect(classifyRoad(undefined)).toBe('unknown');
  });

  it('extracts the road name from Directions HTML', () => {
    expect(extractRoadName('Head <b>north</b> on <b>Main St</b>')).toBe('Main St');
    expect(extractRoadName('Turn <b>left</b>')).toBeUndefined();
  });
});

describe('daylightFactor', () => {
  it('is 1 at noon and the night floor at 2am', () => {
    expect(daylightFactor(noon, DEFAULT_SAFETY_CONFIG)).toBe(1);
    expect(daylightFactor(night, DEFAULT_SAFETY_CONFIG)).toBe(DEFAULT_SAFETY_CONFIG.lighting.nightFloor);
  });
  it('fades through dusk', () => {
    const dusk = daylightFactor(new Date(2025, 5, 1, 19, 30), DEFAULT_SAFETY_CONFIG);
    expect(dusk).toBeGreaterThan(0.25);
    expect(dusk).toBeLessThan(1);
  });
});

describe('countTurns', () => {
  it('counts turn-like maneuvers', () => {
    expect(
      countTurns([
        { distanceM: 1, maneuver: 'turn-left' },
        { distanceM: 1, maneuver: 'straight' },
        { distanceM: 1, maneuver: 'roundabout-right' },
      ]),
    ).toBe(2);
  });
  it('falls back to step count when maneuvers are missing', () => {
    expect(countTurns([{ distanceM: 1 }, { distanceM: 1 }, { distanceM: 1 }])).toBe(2);
  });
});

describe('scoreRoute', () => {
  it('stays within 0-100 and factors sum to the total', () => {
    const r = scoreRoute(input());
    expect(r.total).toBeGreaterThanOrEqual(0);
    expect(r.total).toBeLessThanOrEqual(100);
    const sum = r.factors.reduce((s, f) => s + f.points, 0);
    expect(Math.abs(sum - r.total)).toBeLessThanOrEqual(0.5);
    expect(r.factors.map((f) => f.key)).toEqual(['roadType', 'lighting', 'crime', 'complexity']);
  });

  it('prefers highways over side streets', () => {
    const hw = scoreRoute(input());
    const side = scoreRoute(input({ steps: [{ distanceM: 5000, roadName: 'Oak Ln' }] }));
    expect(hw.total).toBeGreaterThan(side.total);
  });

  it('scores lower at night and with higher crime risk', () => {
    const base = scoreRoute(input({ steps: [{ distanceM: 5000, roadName: 'Oak Ln' }] }));
    const dark = scoreRoute(input({ steps: [{ distanceM: 5000, roadName: 'Oak Ln' }], when: night }));
    const risky = scoreRoute(input({ steps: [{ distanceM: 5000, roadName: 'Oak Ln' }], crimeRisk: 0.9 }));
    expect(dark.total).toBeLessThan(base.total);
    expect(risky.total).toBeLessThan(base.total);
  });

  it('penalises many turns', () => {
    const turny = Array.from({ length: 30 }, () => ({
      distanceM: 170,
      roadName: 'Main St',
      maneuver: 'turn-left',
    }));
    const simple = scoreRoute(input({ steps: [{ distanceM: 5000, roadName: 'Main St', maneuver: 'straight' }] }));
    const complex = scoreRoute(input({ steps: turny }));
    expect(complex.total).toBeLessThan(simple.total);
    expect(complex.factors[3].score).toBe(0);
  });

  it('respects configurable weights', () => {
    const cfg = mergeSafetyConfig({ weights: { roadType: 0, lighting: 0, crime: 1, complexity: 0 } });
    const r = scoreRoute(input({ crimeRisk: 0.25 }), cfg);
    expect(r.total).toBe(75);
    expect(r.label).toBe('Safer');
  });
});

describe('MockCrimeDataSource', () => {
  const path: LatLng[] = [
    { lat: 40.7, lng: -74 },
    { lat: 40.72, lng: -74.01 },
  ];
  it('is deterministic, bounded and riskier at night', async () => {
    const src = new MockCrimeDataSource();
    const a = await src.getRisk(path, noon);
    expect(await src.getRisk(path, noon)).toBe(a);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(1);
    expect(await src.getRisk(path, night)).toBeGreaterThanOrEqual(a);
  });
});

describe('pickRouteIndex', () => {
  const routes = [
    { durationS: 600, safety: { total: 50 } },
    { durationS: 900, safety: { total: 90 } },
    { durationS: 650, safety: { total: 85 } },
  ];
  it('picks per strategy', () => {
    expect(pickRouteIndex(routes, 'fastest')).toBe(0);
    expect(pickRouteIndex(routes, 'safest')).toBe(1);
    expect(pickRouteIndex(routes, 'balanced')).toBe(2);
  });
});
