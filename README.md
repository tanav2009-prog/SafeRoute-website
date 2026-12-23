# SafeRoute

A responsive web app for choosing between the **fastest**, **safest** and **balanced** route, built with React + Vite + TypeScript, the Google Maps JavaScript API, and a small Express proxy.

> **The safety score is an estimate, not a guarantee.** See [Limitations](#limitations).

## Features

- Origin/destination search with Google Places Autocomplete (accessible combobox) and a **Use my location** button
- Directions with `provideRouteAlternatives: true`; **Fastest** (lowest duration, using traffic for driving), **Safest** and **Balanced** tabs, each showing ETA, distance and safety score; the selected route is highlighted on the map
- Transparent, configurable 0–100 safety score with a per-factor breakdown
- Live location (`watchPosition`) with heading arrow, accuracy circle, auto-follow and a pause/resume toggle
- Automatic re-route when you leave the route, periodic ETA refresh, turn-by-turn panel that advances as you move, optional voice (Web Speech API)
- Travel modes (drive, walk, bike, transit), dark/light map, saved places (localStorage)
- Error handling for denied location permission, no routes, offline, and API key/quota errors

## Project structure

```
.env.example            environment template (copy to .env)
server/index.ts         Express proxy (server-side key, geocode proxy, serves dist/)
src/
  App.tsx               orchestration: search, tracking, navigation, reroute
  components/           MapView, PlaceInput, RouteTabs, ScoreBreakdown, TurnPanel, ConsentDialog, SavedPlaces
  hooks/                useTracking (geolocation), browser (online, speech, theme)
  lib/
    directions.ts       Directions/Geocoder wrappers
    maps.ts             Maps JS loader (key from env only)
    geo.ts              haversine, bearing, point-to-polyline projection
    offRoute.ts         off-route detection (pure, tested)
    navigation.ts       step advancing / arrival (pure, tested)
    routes.ts           Fastest/Safest/Balanced selection
    errors.ts           error classification
    savedPlaces.ts      localStorage persistence
    safety/             config, road classification, scoring, CrimeDataSource + mock
```

## Setup

Requires Node.js 20.12+.

```bash
npm install
cp .env.example .env     # then edit .env
npm run dev              # Vite on :5173 and the Express proxy on :8787
```

Other scripts: `npm test`, `npm run typecheck`, `npm run build`, `npm start` (serves the built app + API on `PORT`).

### Google Cloud setup

1. Create a project and **enable billing**.
2. Enable these APIs (APIs & Services → Library):
   - **Maps JavaScript API**
   - **Directions API**
   - **Places API** (and **Places API (New)**; new projects can only use the new Autocomplete. The app uses it and falls back to the legacy service)
   - **Geocoding API**
3. Create **two** API keys (Credentials):
   - **Browser key** → `VITE_GOOGLE_MAPS_API_KEY`. Vite embeds this in the client bundle, so it is visible to users; restrict it (below).
   - **Server key** → `GOOGLE_MAPS_SERVER_KEY`. Used only by the Express proxy; restrict by IP address and to the Geocoding API.
4. Never commit `.env` (it is git-ignored). Only `.env.example` is committed.

#### Restricting the browser key by HTTP referrer

In Credentials → your key → **Application restrictions → Websites (HTTP referrers)**, add only the origins you use, e.g.:

```
http://localhost:5173/*
https://your-domain.example/*
```

Under **API restrictions**, limit the key to Maps JavaScript API, Directions API, Places API (and Places API (New)), and Geocoding API. Set quotas/budget alerts to cap spend. Referrer restrictions deter casual reuse but are not secret-grade protection; that is why anything needing a secret goes through the proxy.

## Safety-score methodology

Each route gets a score from 0 to 100 (higher = safer), the weighted average of four factors, each scored 0–100. Defaults live in `src/lib/safety/config.ts` and every number is overridable (`mergeSafetyConfig`).

| Factor | Default weight | How it is computed |
|---|---|---|
| Road type | 30% | Distance-weighted score per step from its road name: highways/freeways 1.0, main roads/avenues/boulevards 0.75, streets 0.55, lanes/courts/alleys 0.3, unknown 0.5 |
| Lighting & time of day | 25% | Daylight factor from the local time (fixed sunrise 06:30 / sunset 19:00 with 1 h twilight fade, floor 0.25 at night). In the dark, better road classes are assumed to be better lit: `lighting = day + (1 − day) × roadScore × 0.8` |
| Incident data | 30% | `1 − risk`, where risk (0–1) comes from a `CrimeDataSource` sampled along the route (about every 150 m), higher at night |
| Route complexity | 15% | Turns per km (turns, roundabouts, forks, ramps, merges); 0 turns/km → 100, 4+ turns/km → 0 |

The route card's **breakdown** shows each factor's score, weight, points contributed and an explanation. Labels: ≥75 *Safer*, 50–74 *Moderate*, <50 *Use caution*.

**Balanced** ranks routes by `0.5 × safety + 0.5 × speed`, with speed normalised between the fastest and slowest alternative.

### Plugging in real incident data

Implement `CrimeDataSource` (`src/lib/safety/crimeSource.ts`):

```ts
interface CrimeDataSource {
  readonly name: string;
  getRisk(path: LatLng[], when: Date): Promise<number>; // 0 (safe) .. 1 (risky)
}
```

and replace `crimeSource` in `src/App.tsx`. For a real dataset, call it through the Express proxy so credentials and large datasets stay server-side. The bundled `MockCrimeDataSource` produces deterministic **fake** values and is labelled as such in the UI.

## Live updates

- **Off-route detection** (`src/lib/offRoute.ts`): a fix is off-route if it is farther than `max(40 m, GPS accuracy)` from the route polyline; fixes with accuracy worse than 100 m are ignored; 3 consecutive off-route fixes are required (debounce). A 15 s cooldown prevents reroute storms.
- **Re-route / ETA refresh**: while navigating, routes are recalculated from your current position when you go off-route, and every 60 s to refresh the ETA with traffic (this restarts the step list from your position).
- **Turn-by-turn** (`src/lib/navigation.ts`): the step advances when you are nearest to a later step (looking at most 3 steps ahead; never goes backwards). Voice uses `speechSynthesis`.

## Privacy

- Location data **stays in your browser**. SafeRoute does not store it or send it to its own servers; the Express proxy never receives it.
- A consent dialog is shown before any location access (tracking, "Use my location", navigation). It is re-shown on each page load.
- To compute directions, the positions/addresses you request routes for are sent to **Google Maps**, which has its own privacy policy.
- Saved places and the theme are stored in `localStorage` on your device only.

## Limitations

- The safety score is a **heuristic estimate** and **not a guarantee** of safety. It does not know about real-time events, local conditions, or personal circumstances. Use your own judgment.
- Road type is inferred from road *names* in turn instructions (e.g. "I-95", "Oak Ln"), which is approximate and English/US-centric. Unnamed segments count as "unknown".
- Lighting uses a fixed sunrise/sunset and an assumption that larger roads are better lit, not actual street-light data.
- The default incident data is **mock data**. Real datasets vary in coverage, reporting bias and freshness.
- For walking/cycling/transit the same heuristics apply and are less meaningful.
- Traffic-aware ETAs apply to driving only. Availability of alternatives depends on Google.
- Browser geolocation accuracy varies; tracking is limited when the tab is hidden or the device sleeps. Voice availability depends on the browser.
- Re-routing and ETA refresh make additional (billable) Directions calls.
- Developed without a real API key: the Google Maps integration was verified by type-checking and build only, not against live Google services.

## Testing

`npm test` runs Vitest unit tests for scoring (`src/lib/safety/scoring.test.ts`) and for off-route detection, geometry and step advancing (`src/lib/offRoute.test.ts`).
