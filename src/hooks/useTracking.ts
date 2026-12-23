import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError, UserPosition } from '../types';
import { classifyGeolocationError } from '../lib/errors';
import { bearing, haversine } from '../lib/geo';

function toPosition(pos: GeolocationPosition, prev: UserPosition | null): UserPosition {
  const c = pos.coords;
  let heading: number | null = Number.isFinite(c.heading) ? c.heading : null;
  if (heading === null && prev && haversine(prev, { lat: c.latitude, lng: c.longitude }) > 5) {
    heading = bearing(prev, { lat: c.latitude, lng: c.longitude });
  }
  return {
    lat: c.latitude,
    lng: c.longitude,
    accuracy: c.accuracy,
    heading: heading ?? prev?.heading ?? null,
    speed: Number.isFinite(c.speed) ? c.speed : null,
    timestamp: pos.timestamp,
  };
}

/**
 * Wraps navigator.geolocation. Nothing is read until start()/readOnce() is
 * called, and callers are expected to have obtained user consent first.
 * Positions only live in React state; they are never sent to a server.
 */
export function useTracking() {
  const [tracking, setTracking] = useState(false);
  const [position, setPosition] = useState<UserPosition | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const watchId = useRef<number | null>(null);
  const last = useRef<UserPosition | null>(null);

  const stop = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    setTracking(false);
  }, []);

  const start = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setError({ kind: 'position-unavailable', message: 'This browser does not support geolocation.' });
      return;
    }
    if (watchId.current !== null) return;
    setError(null);
    setTracking(true);
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const next = toPosition(pos, last.current);
        last.current = next;
        setPosition(next);
        setError(null);
      },
      (err) => {
        const appError = classifyGeolocationError(err);
        setError(appError);
        if (appError.kind === 'permission') stop();
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 },
    );
  }, [stop]);

  const readOnce = useCallback(
    () =>
      new Promise<UserPosition>((resolve, reject) => {
        if (!('geolocation' in navigator)) {
          reject({ kind: 'position-unavailable', message: 'This browser does not support geolocation.' });
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const p = toPosition(pos, last.current);
            last.current = p;
            setPosition(p);
            resolve(p);
          },
          (err) => {
            const e = classifyGeolocationError(err);
            setError(e);
            reject(e);
          },
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
        );
      }),
    [],
  );

  useEffect(() => stop, [stop]);

  return { tracking, position, error, clearError: () => setError(null), start, stop, readOnce };
}
