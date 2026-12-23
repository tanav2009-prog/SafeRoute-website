export type TravelModeKey = 'driving' | 'walking' | 'bicycling' | 'transit';
export type Strategy = 'fastest' | 'safest' | 'balanced';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface RouteStep {
  instruction: string;
  distanceM: number;
  durationS: number;
  maneuver?: string;
  roadName?: string;
  path: LatLng[];
}

export interface RouteCandidate {
  id: string;
  summary: string;
  distanceM: number;
  /** Duration in seconds, using live traffic when the API provides it. */
  durationS: number;
  steps: RouteStep[];
  path: LatLng[];
  warnings: string[];
  start: LatLng;
  end: LatLng;
  startAddress: string;
  endAddress: string;
}

export type SafetyFactorKey = 'roadType' | 'lighting' | 'crime' | 'complexity';

export interface SafetyFactor {
  key: SafetyFactorKey;
  label: string;
  /** 0-100, higher is safer. */
  score: number;
  /** Normalised weight (weights sum to 1). */
  weight: number;
  /** Points contributed to the total (score * weight). */
  points: number;
  detail: string;
}

export interface SafetyResult {
  /** 0-100, higher is safer. */
  total: number;
  label: 'Safer' | 'Moderate' | 'Use caution';
  factors: SafetyFactor[];
}

export interface ScoredRoute extends RouteCandidate {
  safety: SafetyResult;
}

export interface PlaceRef {
  label: string;
  placeId?: string;
  location?: LatLng;
}

export interface UserPosition extends LatLng {
  accuracy: number;
  heading: number | null;
  speed: number | null;
  timestamp: number;
}

export type AppErrorKind =
  | 'permission'
  | 'position-unavailable'
  | 'timeout'
  | 'no-routes'
  | 'offline'
  | 'quota'
  | 'key'
  | 'unknown';

export interface AppError {
  kind: AppErrorKind;
  message: string;
}
