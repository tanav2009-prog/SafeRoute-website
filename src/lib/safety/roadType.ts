import type { SafetyConfig } from './config';

export type RoadClass = 'highway' | 'main' | 'street' | 'local' | 'unknown';

const HIGHWAY =
  /\b(i-\d+|interstate|hwy|highway|fwy|freeway|expressway|expy|turnpike|tpke|us-\d+|sr-\d+|state route|motorway|autobahn|route \d+|rte \d+|[am]\d{1,3})\b/i;
const MAIN = /\b(ave|avenue|blvd|boulevard|parkway|pkwy|road|rd|broadway|main|bridge)\b/i;
const LOCAL = /\b(ln|lane|ct|court|pl|place|way|cir|circle|alley|trail|path|terrace|ter|close|mews)\b/i;
const STREET = /\b(st|street|dr|drive)\b/i;

export function classifyRoad(name?: string): RoadClass {
  if (!name) return 'unknown';
  if (HIGHWAY.test(name)) return 'highway';
  if (MAIN.test(name)) return 'main';
  if (LOCAL.test(name)) return 'local';
  if (STREET.test(name)) return 'street';
  return 'unknown';
}

export function roadScore(name: string | undefined, config: SafetyConfig): number {
  return config.roadScores[classifyRoad(name)];
}

const DIRECTION_WORDS =
  /^(north|south|east|west|northeast|northwest|southeast|southwest|left|right|straight|slight left|slight right|sharp left|sharp right)$/i;

/**
 * Directions instructions wrap the road name in <b> tags, e.g.
 * "Head <b>north</b> on <b>Main St</b>". Returns the last bold segment
 * that is not just a compass/turn word.
 */
export function extractRoadName(htmlInstruction: string): string | undefined {
  const bolds = [...htmlInstruction.matchAll(/<b>(.*?)<\/b>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, '').trim())
    .filter((t) => t && !DIRECTION_WORDS.test(t));
  return bolds.length ? bolds[bolds.length - 1] : undefined;
}

export function stripHtml(html: string): string {
  return html
    .replace(/<div[^>]*>/gi, ' — ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}
