import type { LatLng } from '../../types';
import { samplePath } from '../geo';

/**
 * Pluggable incident/crime data. Implement this interface (e.g. backed by a
 * city open-data API called through the Express proxy) and pass it to the app
 * to replace the mock.
 */
export interface CrimeDataSource {
  readonly name: string;
  /**
   * Average incident risk along the path, from 0 (no risk) to 1 (very high),
   * for the given time (risk is usually higher at night).
   */
  getRisk(path: LatLng[], when: Date): Promise<number>;
}

const CELL_DEGREES = 0.004; // ~400 m

/** Deterministic pseudo-random value in [0,1) for a grid cell. */
function cellNoise(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Fake, deterministic data for development and tests. Not real crime statistics. */
export class MockCrimeDataSource implements CrimeDataSource {
  readonly name = 'Mock data (not real statistics)';

  async getRisk(path: LatLng[], when: Date): Promise<number> {
    const points = samplePath(path, 150);
    if (points.length === 0) return 0.3;
    const hour = when.getHours();
    const nightMultiplier = hour >= 21 || hour < 5 ? 1.3 : 1;
    let sum = 0;
    for (const p of points) {
      const cx = Math.floor(p.lat / CELL_DEGREES);
      const cy = Math.floor(p.lng / CELL_DEGREES);
      sum += 0.1 + cellNoise(cx, cy) * 0.6;
    }
    return Math.min(1, (sum / points.length) * nightMultiplier);
  }
}
