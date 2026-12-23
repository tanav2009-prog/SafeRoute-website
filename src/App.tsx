import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppError, LatLng, PlaceRef, ScoredRoute, Strategy, TravelModeKey } from './types';
import { MapView } from './components/MapView';
import { PlaceInput } from './components/PlaceInput';
import { RouteTabs } from './components/RouteTabs';
import { ScoreBreakdown } from './components/ScoreBreakdown';
import { TurnPanel } from './components/TurnPanel';
import { ConsentDialog } from './components/ConsentDialog';
import { SavedPlaces } from './components/SavedPlaces';
import { useOnline, useSpeech, useTheme } from './hooks/browser';
import { useTracking } from './hooks/useTracking';
import { fetchRoutes, reverseGeocode } from './lib/directions';
import { classifyMapsError, MISSING_KEY_MESSAGE, offlineError } from './lib/errors';
import { advanceStep } from './lib/navigation';
import { evaluateOffRoute, initialOffRouteState, type OffRouteState } from './lib/offRoute';
import { MAPS_API_KEY, loadGoogleMaps, onMapsAuthFailure } from './lib/maps';
import { pickRouteIndex } from './lib/routes';
import { MockCrimeDataSource, type CrimeDataSource } from './lib/safety/crimeSource';
import { DEFAULT_SAFETY_CONFIG } from './lib/safety/config';
import { scoreRoute } from './lib/safety/scoring';
import { addPlace, loadSavedPlaces, persistSavedPlaces } from './lib/savedPlaces';

// Swap this for a real CrimeDataSource implementation to use real data.
const crimeSource: CrimeDataSource = new MockCrimeDataSource();

const MODES: { key: TravelModeKey; label: string }[] = [
  { key: 'driving', label: 'Drive' },
  { key: 'walking', label: 'Walk' },
  { key: 'bicycling', label: 'Bike' },
  { key: 'transit', label: 'Transit' },
];

const REROUTE_COOLDOWN_MS = 15_000;
const ETA_REFRESH_MS = 60_000;

async function scoreAll(
  origin: PlaceRef | LatLng,
  destination: PlaceRef | LatLng,
  mode: TravelModeKey,
): Promise<ScoredRoute[]> {
  const candidates = await fetchRoutes(origin, destination, mode);
  const when = new Date();
  return Promise.all(
    candidates.map(async (c) => {
      const crimeRisk = await crimeSource.getRisk(c.path, when);
      const safety = scoreRoute(
        { path: c.path, steps: c.steps, distanceM: c.distanceM, when, crimeRisk },
        DEFAULT_SAFETY_CONFIG,
      );
      return { ...c, safety };
    }),
  );
}

export default function App() {
  const online = useOnline();
  const [theme, toggleTheme] = useTheme();
  const speech = useSpeech();
  const tracker = useTracking();

  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState<AppError | null>(
    MAPS_API_KEY ? null : { kind: 'key', message: MISSING_KEY_MESSAGE },
  );

  const [originText, setOriginText] = useState('');
  const [destText, setDestText] = useState('');
  const [origin, setOrigin] = useState<PlaceRef | null>(null);
  const [dest, setDest] = useState<PlaceRef | null>(null);
  const [mode, setMode] = useState<TravelModeKey>('driving');

  const [routes, setRoutes] = useState<ScoredRoute[]>([]);
  const [strategy, setStrategy] = useState<Strategy>('balanced');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [notice, setNotice] = useState('');

  const [saved, setSaved] = useState<PlaceRef[]>(() => loadSavedPlaces());
  const [consentGiven, setConsentGiven] = useState(false);
  const [pendingConsent, setPendingConsent] = useState<(() => void) | null>(null);
  const [following, setFollowing] = useState(true);

  const [navigating, setNavigating] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [distToManeuver, setDistToManeuver] = useState<number | null>(null);

  const picks = useMemo<Record<Strategy, number>>(
    () => ({
      fastest: Math.max(0, pickRouteIndex(routes, 'fastest')),
      safest: Math.max(0, pickRouteIndex(routes, 'safest')),
      balanced: Math.max(0, pickRouteIndex(routes, 'balanced')),
    }),
    [routes],
  );
  const selected: ScoredRoute | undefined = routes[selectedIndex];

  // Latest values for async callbacks/intervals without re-subscribing
  const latest = useRef({ routes, strategy, mode, position: tracker.position, navigating, online, speak: speech.speak });
  latest.current = { routes, strategy, mode, position: tracker.position, navigating, online, speak: speech.speak };
  const navDest = useRef<LatLng | null>(null);
  const offState = useRef<OffRouteState>(initialOffRouteState);
  const busy = useRef(false);
  const lastReroute = useRef(0);

  useEffect(() => {
    onMapsAuthFailure(() =>
      setMapsError({ kind: 'key', message: 'Google Maps rejected the API key. Check key restrictions, enabled APIs and billing (see README).' }),
    );
    if (!MAPS_API_KEY) return;
    loadGoogleMaps()
      .then(() => setMapsReady(true))
      .catch(() =>
        setMapsError({ kind: 'offline', message: 'Could not load Google Maps. Check your connection and reload.' }),
      );
  }, []);

  const applyRoutes = useCallback((next: ScoredRoute[], strat: Strategy) => {
    setRoutes(next);
    setSelectedIndex(Math.max(0, pickRouteIndex(next, strat)));
    setStepIndex(0);
    setDistToManeuver(null);
    offState.current = initialOffRouteState;
  }, []);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    if (!mapsReady || busy.current) return;
    const o = origin && origin.label === originText ? origin : originText.trim() ? { label: originText.trim() } : null;
    const d = dest && dest.label === destText ? dest : destText.trim() ? { label: destText.trim() } : null;
    if (!o || !d) {
      setError({ kind: 'unknown', message: 'Enter both an origin and a destination.' });
      return;
    }
    if (!online) {
      setError(offlineError());
      return;
    }
    busy.current = true;
    setLoading(true);
    setError(null);
    setNavigating(false);
    try {
      applyRoutes(await scoreAll(o, d, mode), strategy);
    } catch (err) {
      setRoutes([]);
      setError(classifyMapsError(err));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  // Re-route from the user's current position to the active destination
  const rerouteFromHere = useCallback(
    async (reason: 'off-route' | 'refresh') => {
      const { position, mode: m, strategy: strat, online: isOnline } = latest.current;
      if (!position || !navDest.current || busy.current || !isOnline) return;
      busy.current = true;
      lastReroute.current = Date.now();
      try {
        const next = await scoreAll({ lat: position.lat, lng: position.lng }, navDest.current, m);
        applyRoutes(next, strat);
        if (reason === 'off-route') {
          setNotice('You went off route. Rerouted.');
          latest.current.speak('Rerouting');
        } else {
          setNotice('ETA updated with current traffic.');
        }
      } catch (err) {
        setError(classifyMapsError(err));
      } finally {
        busy.current = false;
      }
    },
    [applyRoutes],
  );

  // Follow progress, advance steps, detect off-route
  useEffect(() => {
    const pos = tracker.position;
    if (!navigating || !pos || !selected) return;

    const progress = advanceStep(selected.steps, stepIndex, pos);
    if (progress.index !== stepIndex) {
      setStepIndex(progress.index);
      latest.current.speak(selected.steps[progress.index]?.instruction ?? '');
    }
    setDistToManeuver(progress.distanceToManeuverM);

    if (progress.arrived) {
      setNavigating(false);
      setNotice('You have arrived.');
      latest.current.speak('You have arrived');
      return;
    }

    const result = evaluateOffRoute(offState.current, pos, selected.path);
    offState.current = result.state;
    if (result.offRoute && Date.now() - lastReroute.current > REROUTE_COOLDOWN_MS) {
      offState.current = initialOffRouteState;
      void rerouteFromHere('off-route');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracker.position]);

  // Periodic ETA refresh with traffic while navigating
  useEffect(() => {
    if (!navigating) return;
    const id = window.setInterval(() => void rerouteFromHere('refresh'), ETA_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [navigating, rerouteFromHere]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(''), 6000);
    return () => window.clearTimeout(id);
  }, [notice]);

  function ensureConsent(action: () => void) {
    if (consentGiven) action();
    else setPendingConsent(() => action);
  }

  function useMyLocation() {
    ensureConsent(async () => {
      try {
        const p = await tracker.readOnce();
        const here = { lat: p.lat, lng: p.lng };
        setOriginText('My location');
        setOrigin({ label: 'My location', location: here });
        const address = await reverseGeocode(here);
        if (address) {
          setOriginText(address);
          setOrigin({ label: address, location: here });
        }
        setError(null);
      } catch (e) {
        setError(e as AppError);
      }
    });
  }

  function toggleTracking() {
    if (tracker.tracking) {
      tracker.stop();
      setNavigating(false);
    } else {
      ensureConsent(() => {
        tracker.start();
        setFollowing(true);
      });
    }
  }

  function startNavigation() {
    if (!selected) return;
    ensureConsent(() => {
      navDest.current = selected.end;
      offState.current = initialOffRouteState;
      lastReroute.current = Date.now();
      setStepIndex(0);
      setDistToManeuver(null);
      setNavigating(true);
      setFollowing(true);
      tracker.start();
      latest.current.speak(selected.steps[0]?.instruction ?? '');
    });
  }

  function savePlace(text: string, place: PlaceRef | null) {
    const p = place && place.label === text ? place : { label: text.trim() };
    const next = addPlace(saved, p);
    setSaved(next);
    persistSavedPlaces(next);
  }

  function removePlace(p: PlaceRef) {
    const next = saved.filter((x) => x.label !== p.label);
    setSaved(next);
    persistSavedPlaces(next);
  }

  function usePlace(p: PlaceRef, as: 'origin' | 'destination') {
    if (as === 'origin') {
      setOriginText(p.label);
      setOrigin(p);
    } else {
      setDestText(p.label);
      setDest(p);
    }
  }

  const banners: AppError[] = [
    ...(mapsError ? [mapsError] : []),
    ...(!online ? [offlineError()] : []),
    ...(error ? [error] : []),
    ...(tracker.error ? [tracker.error] : []),
  ];

  return (
    <div className="app">
      <a className="skip" href="#panel">
        Skip to controls
      </a>
      <div className="map-wrap">
        {mapsReady ? (
          <MapView
            routes={routes}
            selectedIndex={selectedIndex}
            position={tracker.position}
            following={following && tracker.tracking}
            dark={theme === 'dark'}
            onUserPan={() => setFollowing(false)}
          />
        ) : (
          <div className="map placeholder" role="status">
            {mapsError ? 'Map unavailable' : 'Loading map…'}
          </div>
        )}
        {tracker.tracking && (
          <button
            type="button"
            className="follow-btn"
            aria-pressed={following}
            onClick={() => setFollowing((f) => !f)}
          >
            {following ? 'Following: on' : 'Following: paused — tap to resume'}
          </button>
        )}
      </div>

      <aside className="panel" id="panel" aria-label="Route planner">
        <header className="panel-head">
          <h1>SafeRoute</h1>
          <button type="button" className="btn secondary small" onClick={toggleTheme} aria-pressed={theme === 'dark'}>
            {theme === 'dark' ? '☀ Light map' : '☾ Dark map'}
          </button>
        </header>

        <div className="banners" aria-live="polite">
          {banners.map((b, i) => (
            <div key={`${b.kind}-${i}`} role="alert" className={`banner banner-${b.kind}`}>
              {b.message}
              {b === error && (
                <button type="button" className="link-btn" onClick={() => setError(null)}>
                  Dismiss
                </button>
              )}
            </div>
          ))}
          {notice && (
            <div role="status" className="banner banner-info">
              {notice}
            </div>
          )}
        </div>

        <form onSubmit={search} className="search">
          <PlaceInput
            label="Origin"
            value={originText}
            mapsReady={mapsReady}
            placeholder="Starting point"
            onTextChange={setOriginText}
            onSelect={setOrigin}
            onSave={() => savePlace(originText, origin)}
            trailing={
              <button type="button" className="icon-btn" onClick={useMyLocation} aria-label="Use my location" title="Use my location" disabled={!mapsReady}>
                ⌖
              </button>
            }
          />
          <PlaceInput
            label="Destination"
            value={destText}
            mapsReady={mapsReady}
            placeholder="Where to?"
            onTextChange={setDestText}
            onSelect={setDest}
            onSave={() => savePlace(destText, dest)}
          />

          <div className="modes" role="group" aria-label="Travel mode">
            {MODES.map((m) => (
              <button
                key={m.key}
                type="button"
                className={mode === m.key ? 'chip active' : 'chip'}
                aria-pressed={mode === m.key}
                onClick={() => setMode(m.key)}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button type="submit" className="btn primary block" disabled={!mapsReady || loading}>
            {loading ? 'Finding routes…' : 'Find routes'}
          </button>
        </form>

        {routes.length > 0 && selected && (
          <>
            <RouteTabs
              strategy={strategy}
              onStrategy={(s) => {
                setStrategy(s);
                setSelectedIndex(picks[s]);
                setStepIndex(0);
              }}
              picks={picks}
              routes={routes}
              selectedIndex={selectedIndex}
              onSelectRoute={(i) => {
                setSelectedIndex(i);
                setStepIndex(0);
              }}
            />
            <ScoreBreakdown safety={selected.safety} sourceName={crimeSource.name} />
            {selected.warnings.map((w) => (
              <p key={w} className="note">
                ⚠ {w}
              </p>
            ))}
            {navigating ? (
              <>
                <TurnPanel
                  steps={selected.steps}
                  currentIndex={stepIndex}
                  distanceToManeuverM={distToManeuver}
                  voiceSupported={speech.supported}
                  voiceEnabled={speech.enabled}
                  onVoice={speech.setEnabled}
                />
                <button type="button" className="btn secondary block" onClick={() => setNavigating(false)}>
                  End navigation
                </button>
              </>
            ) : (
              <button type="button" className="btn primary block" onClick={startNavigation}>
                Start navigation
              </button>
            )}
          </>
        )}

        <div className="tracking">
          <button type="button" className="btn secondary block" onClick={toggleTracking} aria-pressed={tracker.tracking}>
            {tracker.tracking ? 'Stop live location' : 'Start live location'}
          </button>
        </div>

        <SavedPlaces places={saved} onUse={usePlace} onRemove={removePlace} />

        <footer className="footer">
          <p>
            Privacy: your location stays in this browser and is never stored or sent to SafeRoute servers. Safety scores
            are estimates based on {crimeSource.name.toLowerCase()} and heuristics, not a guarantee of safety. Stay
            aware of your surroundings.
          </p>
        </footer>
      </aside>

      {pendingConsent && (
        <ConsentDialog
          onAccept={() => {
            const action = pendingConsent;
            setConsentGiven(true);
            setPendingConsent(null);
            action();
          }}
          onDecline={() => setPendingConsent(null)}
        />
      )}
    </div>
  );
}
