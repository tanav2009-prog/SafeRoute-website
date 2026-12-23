import type { AppError } from '../types';

export const MISSING_KEY_MESSAGE =
  'No Google Maps API key found. Copy .env.example to .env, set VITE_GOOGLE_MAPS_API_KEY and restart the dev server.';

export function offlineError(): AppError {
  return {
    kind: 'offline',
    message: 'You appear to be offline. Routes will refresh when your connection returns.',
  };
}

export function classifyGeolocationError(err: { code?: number; message?: string }): AppError {
  switch (err.code) {
    case 1:
      return {
        kind: 'permission',
        message:
          'Location permission was denied. You can still type an origin, or allow location access in your browser settings and try again.',
      };
    case 2:
      return {
        kind: 'position-unavailable',
        message: 'Your position is currently unavailable. Check GPS/Wi-Fi and try again.',
      };
    case 3:
      return { kind: 'timeout', message: 'Getting your location timed out. Please try again.' };
    default:
      return { kind: 'unknown', message: err.message || 'Could not read your location.' };
  }
}

/** Maps Directions/Geocoding failures (status codes or thrown errors) to friendly messages. */
export function classifyMapsError(err: unknown): AppError {
  const e = err as { code?: string | number; status?: string; message?: string } | null;
  const code = String(e?.code ?? e?.status ?? '');
  const text = `${code} ${e?.message ?? ''}`.toUpperCase();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) return offlineError();
  if (/ZERO_RESULTS|NOT_FOUND/.test(text)) {
    return {
      kind: 'no-routes',
      message: 'No routes found between those places for this travel mode. Try different places or another mode.',
    };
  }
  if (/OVER_QUERY_LIMIT|OVER_DAILY_LIMIT|RESOURCE_EXHAUSTED|MAX_ROUTE_LENGTH/.test(text)) {
    return {
      kind: 'quota',
      message: 'The Google Maps quota has been reached. Please wait a bit and try again.',
    };
  }
  if (/REQUEST_DENIED|INVALID_REQUEST|PERMISSION_DENIED|API_KEY|AUTH/.test(text)) {
    return {
      kind: 'key',
      message:
        'Google Maps rejected the request. Check that the key is valid, the required APIs are enabled and billing is set up.',
    };
  }
  return { kind: 'unknown', message: 'Something went wrong while contacting Google Maps. Please try again.' };
}
