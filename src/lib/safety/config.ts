export interface SafetyConfig {
  /** Relative importance of each factor; normalised to sum to 1 at scoring time. */
  weights: {
    roadType: number;
    lighting: number;
    crime: number;
    complexity: number;
  };
  /** Score (0-1) given to each road class. */
  roadScores: {
    highway: number;
    main: number;
    street: number;
    local: number;
    unknown: number;
  };
  lighting: {
    /** Local hour (0-24) when the sun rises / sets. A fixed approximation. */
    sunriseHour: number;
    sunsetHour: number;
    /** Hours over which light fades in/out around sunrise and sunset. */
    twilightHours: number;
    /** Lighting factor in full darkness before road lighting is considered. */
    nightFloor: number;
    /** How strongly better road classes are assumed to be street-lit (0-1). */
    litRoadFactor: number;
  };
  complexity: {
    /** Turns per km at which the complexity score reaches 0. */
    turnsPerKmForZero: number;
  };
  labels: {
    /** Totals at or above this are labelled "Safer". */
    safer: number;
    /** Totals at or above this (and below `safer`) are "Moderate". */
    moderate: number;
  };
}

export const DEFAULT_SAFETY_CONFIG: SafetyConfig = {
  weights: { roadType: 0.3, lighting: 0.25, crime: 0.3, complexity: 0.15 },
  roadScores: { highway: 1, main: 0.75, street: 0.55, local: 0.3, unknown: 0.5 },
  lighting: {
    sunriseHour: 6.5,
    sunsetHour: 19,
    twilightHours: 1,
    nightFloor: 0.25,
    litRoadFactor: 0.8,
  },
  complexity: { turnsPerKmForZero: 4 },
  labels: { safer: 75, moderate: 50 },
};

/** Shallow-per-section merge so callers can override a single value. */
export function mergeSafetyConfig(overrides: DeepPartial<SafetyConfig> = {}): SafetyConfig {
  const base = DEFAULT_SAFETY_CONFIG;
  return {
    weights: { ...base.weights, ...overrides.weights },
    roadScores: { ...base.roadScores, ...overrides.roadScores },
    lighting: { ...base.lighting, ...overrides.lighting },
    complexity: { ...base.complexity, ...overrides.complexity },
    labels: { ...base.labels, ...overrides.labels },
  };
}

type DeepPartial<T> = { [K in keyof T]?: Partial<T[K]> };
