import type { PlaceRef } from '../types';

const KEY = 'saferoute.savedPlaces';

function isPlace(v: unknown): v is PlaceRef {
  return !!v && typeof (v as PlaceRef).label === 'string';
}

export function loadSavedPlaces(storage: Pick<Storage, 'getItem'> = localStorage): PlaceRef[] {
  try {
    const parsed = JSON.parse(storage.getItem(KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isPlace) : [];
  } catch {
    return [];
  }
}

export function persistSavedPlaces(places: PlaceRef[], storage: Pick<Storage, 'setItem'> = localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(places));
  } catch {
    // storage may be full or disabled (private mode); saved places are best-effort
  }
}

export function addPlace(places: PlaceRef[], place: PlaceRef): PlaceRef[] {
  if (places.some((p) => p.label === place.label)) return places;
  return [...places, place];
}
