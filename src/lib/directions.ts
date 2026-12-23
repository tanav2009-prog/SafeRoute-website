import type { LatLng, PlaceRef, RouteCandidate, TravelModeKey } from '../types';
import { extractRoadName, stripHtml } from './safety/roadType';

const MODE_MAP: Record<TravelModeKey, () => google.maps.TravelMode> = {
  driving: () => google.maps.TravelMode.DRIVING,
  walking: () => google.maps.TravelMode.WALKING,
  bicycling: () => google.maps.TravelMode.BICYCLING,
  transit: () => google.maps.TravelMode.TRANSIT,
};

const toLiteral = (p: google.maps.LatLng): LatLng => ({ lat: p.lat(), lng: p.lng() });

export function toDirectionsLocation(
  place: PlaceRef | LatLng,
): google.maps.DirectionsRequest['origin'] {
  if ('label' in place) {
    if (place.location) return place.location;
    if (place.placeId) return { placeId: place.placeId } as unknown as google.maps.DirectionsRequest['origin'];
    return place.label;
  }
  return place;
}

function convertRoute(route: google.maps.DirectionsRoute, index: number): RouteCandidate {
  const leg = route.legs[0];
  const steps = leg.steps.map((s) => {
    const html = s.instructions ?? '';
    return {
      instruction: stripHtml(html) || 'Continue',
      distanceM: s.distance?.value ?? 0,
      durationS: s.duration?.value ?? 0,
      maneuver: (s as { maneuver?: string }).maneuver || undefined,
      roadName: extractRoadName(html),
      path: (s.path ?? []).map(toLiteral),
    };
  });
  const path = steps.flatMap((s) => s.path);
  const duration = leg.duration_in_traffic?.value ?? leg.duration?.value ?? 0;
  return {
    id: `route-${index}`,
    summary: route.summary || `Route ${index + 1}`,
    distanceM: leg.distance?.value ?? 0,
    durationS: duration,
    steps,
    path: path.length ? path : (route.overview_path ?? []).map(toLiteral),
    warnings: route.warnings ?? [],
    start: toLiteral(leg.start_location),
    end: toLiteral(leg.end_location),
    startAddress: leg.start_address,
    endAddress: leg.end_address,
  };
}

/** Requests alternatives; driving uses live traffic. Throws a Maps error (with `code`) on failure. */
export async function fetchRoutes(
  origin: PlaceRef | LatLng,
  destination: PlaceRef | LatLng,
  mode: TravelModeKey,
): Promise<RouteCandidate[]> {
  const request: google.maps.DirectionsRequest = {
    origin: toDirectionsLocation(origin),
    destination: toDirectionsLocation(destination),
    travelMode: MODE_MAP[mode](),
    provideRouteAlternatives: true,
  };
  if (mode === 'driving') {
    request.drivingOptions = {
      departureTime: new Date(),
      trafficModel: google.maps.TrafficModel.BEST_GUESS,
    };
  } else if (mode === 'transit') {
    request.transitOptions = { departureTime: new Date() };
  }

  const result = await new google.maps.DirectionsService().route(request);
  if (!result.routes.length) throw { code: 'ZERO_RESULTS' };
  return result.routes.filter((r) => r.legs.length > 0).map(convertRoute);
}

/** Best-effort reverse geocode to label "My location". */
export async function reverseGeocode(p: LatLng): Promise<string | null> {
  try {
    const { results } = await new google.maps.Geocoder().geocode({ location: p });
    return results[0]?.formatted_address ?? null;
  } catch {
    return null;
  }
}
