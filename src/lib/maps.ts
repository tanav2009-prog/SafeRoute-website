export const MAPS_API_KEY: string = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();

let loading: Promise<void> | null = null;
let authFailureListener: (() => void) | null = null;

export function onMapsAuthFailure(cb: () => void) {
  authFailureListener = cb;
}

/** Loads the Maps JavaScript API once. The key comes only from the environment. */
export function loadGoogleMaps(): Promise<void> {
  if (!MAPS_API_KEY) return Promise.reject(new Error('MISSING_KEY'));
  if (typeof google !== 'undefined' && google.maps?.places) return Promise.resolve();
  if (loading) return loading;

  loading = new Promise<void>((resolve, reject) => {
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () =>
      authFailureListener?.();
    (window as unknown as Record<string, () => void>).__saferouteMapsReady = () => resolve();

    const params = new URLSearchParams({
      key: MAPS_API_KEY,
      libraries: 'places,geometry',
      v: 'weekly',
      callback: '__saferouteMapsReady',
    });
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.onerror = () => {
      loading = null;
      reject(new Error('NETWORK_ERROR'));
    };
    document.head.appendChild(script);
  });
  return loading;
}
