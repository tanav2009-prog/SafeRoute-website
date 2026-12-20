# SafeRoute

SafeRoute compares route alternatives by travel time and an **illustrative safety estimate**. It supports driving, walking, cycling, and transit; live location and turn-by-turn progress; optional voice instructions; map styles; and locally saved destinations.

## Setup

1. Install Node.js 20.12 or newer.
2. In Google Cloud, enable billing and the **Maps JavaScript API**, **Directions API**, **Places API**, and **Geocoding API**. Create a browser API key. Restrict it to your exact HTTP referrers (including your local development URL, e.g. `http://localhost:3000/*`) and to those APIs. Google may require enabling Places API (New) for your project; this app uses the Maps JavaScript Places Autocomplete service.
3. Copy `.env.example` to `.env` and set `VITE_GOOGLE_MAPS_API_KEY` to your key. Optionally set `PORT`.
4. Run `npm start` and open <http://localhost:3000>. Run `npm test` for unit tests.

This app uses plain JavaScript and a small dependency-free Node server, not Vite; the `VITE_` name is retained for configuration compatibility. The server serves the browser key at `/config.js`: **browser Maps keys are public by design**, not secrets. HTTP-referrer and API restrictions, quota limits, and billing alerts are essential. There are no server-side credentials or external data services to proxy; never put a secret in this variable. If adding a private server-side provider, use an authenticated server-side proxy and keep its secret in a separate server-only environment variable.

## How scores work

The configurable weights and incident-source interface are in `scoring.js`. Each component is normalized to 0–1, multiplied by its weight, summed, and scaled to 0–100:

| Factor | Default weight | Estimate |
| --- | ---: | --- |
| Road type | 25 | 45% baseline plus 55% for the distance share of steps whose instructions mention highways, freeways, ramps, or similar major roads. |
| Lighting and time | 20 | Full credit from 06:00 to 19:59 local time; at night 45% plus 35% of the estimated major-road share. Actual lighting is not measured. |
| Incidents | 35 | Full credit minus 20% per simulated point within 150 m of the route, capped at five. |
| Complexity | 20 | Full credit minus 5% per estimated turn, ramp, fork, or roundabout, capped at 20. |

`mockIncidentSource.count(route)` is a synchronous, replaceable interface with two **synthetic demonstration points**, not real crime data. A real, appropriately licensed local dataset can implement the same interface. Road classifications are inferred from instruction text and may be inaccurate or language-dependent. Time is the device's local time, not necessarily the route's time zone. The score is **not a guarantee of safety**, does not predict crime, and must not be used as an emergency or personal-safety decision system. Consult local guidance and remain aware of your surroundings.

Fastest uses traffic duration when Google provides it and otherwise ordinary duration. Safest has the highest score. Balanced maximizes `safety / 100 - 0.5 * (duration / fastestDuration - 1)`. Alternatives may coincide, and Google may return only one route or no alternatives for a travel mode. Traffic estimates and alternative availability depend on Google.

## Location, privacy, and limitations

An in-app prompt appears before each location request or tracking session; the browser also asks for permission. Tracking uses `watchPosition`, an accuracy circle, and a heading marker. Three consecutive position updates beyond 60 m plus reported GPS accuracy trigger a reroute, at most once per 30 seconds; routes refresh every two minutes. GPS inaccuracies, simplified route geometry, intersections, and network availability can affect progress and rerouting. Do not rely on the app for navigation while driving; follow road signs and applicable laws.

Location processing and saved places stay in the browser, and saved places can be removed in the app or by clearing site storage. Google receives route requests, including origin and destination (and your current coordinates when using location-based routing), as well as Places and map requests; these are subject to Google's terms and privacy policy. The Node server does not collect location data. Geolocation requires a secure context (HTTPS or localhost). Voice requires browser speech synthesis support. Offline use and background navigation are not supported. API billing, quotas, referrer restrictions, or denied permissions can prevent functionality.
