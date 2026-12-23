import { scoreRoute, chooseRoutes } from './scoring.js';
import { isOffRoute, nearestStepIndex } from './navigation.js';

const $ = id => document.getElementById(id);
let map, directions, currentPosition, locationMarker, accuracyCircle, watchId = null;
let routes = [], choices = {}, selected = 'balanced', lines = [], markers = [], stepIndex = 0;
let following = true, dark = false, offRouteCount = 0, lastReroute = 0, requestId = 0, loading = false;
const darkStyle = [
  { elementType: 'geometry', stylers: [{ color: '#192744' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#bdcde9' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#192744' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#40547a' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0c1730' }] }
];
const message = text => { $('message').textContent = text; };
const textOnly = html => { const el = document.createElement('div'); el.innerHTML = html || ''; return el.textContent; };
const legs = route => route.legs || [];
const routeSteps = route => legs(route).flatMap(leg => leg.steps || []);
const total = (route, key) => legs(route).reduce((sum, leg) => sum + (key === 'duration' ? (leg.duration_in_traffic?.value ?? leg.duration?.value ?? 0) : (leg.distance?.value ?? 0)), 0);
const durationText = seconds => seconds >= 3600 ? `${Math.floor(seconds / 3600)} hr ${Math.round((seconds % 3600) / 60)} min` : `${Math.max(1, Math.round(seconds / 60))} min`;
const distanceText = meters => meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;

function initMap() {
  map = new google.maps.Map($('map'), { center: { lat: 39.5, lng: -98.35 }, zoom: 4, disableDefaultUI: true, zoomControl: true, clickableIcons: false });
  directions = new google.maps.DirectionsService();
  for (const id of ['origin', 'destination']) new google.maps.places.Autocomplete($(id), { fields: ['formatted_address', 'name'] });
}

window.gm_authFailure = () => message('Google Maps authentication failed. Check your API key, enabled APIs, billing, and referrer restrictions.');
const key = window.SAFEROUTE_CONFIG?.mapsKey;
const externalMaps = !key || key === "your_browser_restricted_key";
if (externalMaps) {
  document.querySelector('#route-form [type=submit] span').textContent = 'Open in Google Maps';
  for (const id of ['theme', 'track', 'follow', 'locate']) $(id).hidden = true;
  $('map-empty').querySelector('strong').textContent = 'Directions in Google Maps';
  $('map-empty').lastElementChild.textContent = 'Enter both locations to open directions in a new tab. In-app route comparisons need a Maps API key.';
} else {
  window.initSafeRoute = initMap;
  const script = document.createElement('script');
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places&callback=initSafeRoute`;
  script.async = true;
  script.onerror = () => message('Could not load Google Maps. Check your connection and API configuration.');
  document.head.append(script);
}

function requestRoutes(origin, { fit = true, quiet = false } = {}) {
  if (!directions) { message('The map is not ready. Check your API key and connection.'); return; }
  if (!navigator.onLine) { message('You are offline. Reconnect to find or refresh routes.'); return; }
  if (!$('destination').value.trim()) { message('Enter a destination first.'); return; }
  const id = ++requestId;
  loading = true;
  if (!quiet) message('Finding routes…');
  const mode = $('mode').value;
  const request = { origin, destination: $('destination').value.trim(), travelMode: google.maps.TravelMode[mode], provideRouteAlternatives: true };
  if (mode === 'DRIVING') request.drivingOptions = { departureTime: new Date(), trafficModel: google.maps.TrafficModel.BEST_GUESS };
  directions.route(request, (result, status) => {
    if (id !== requestId) return;
    loading = false;
    if (status !== 'OK' || !result?.routes?.length) {
      const error = status === 'ZERO_RESULTS' || status === 'NOT_FOUND' ? 'No routes found. Try different locations or another travel mode.' : status === 'OVER_QUERY_LIMIT' || status === 'REQUEST_DENIED' ? 'Maps request denied or quota exceeded. Check your API configuration and billing.' : `Could not find routes (${status}). Please try again.`;
      message(error);
      return;
    }
    routes = result.routes.map(route => ({ ...route, safety: scoreRoute(route) }));
    choices = chooseRoutes(routes);
    stepIndex = 0;
    offRouteCount = 0;
    $('results').hidden = false;
    $('map-empty').hidden = true;
    message('');
    renderRoutes(fit);
  });
}

function renderRoutes(fit = false) {
  const options = $('route-options');
  options.replaceChildren();
  const labels = { fastest: ['Fastest', '⚡'], safest: ['Safest', '✧'], balanced: ['Balanced', '⚖'] };
  for (const [name, [label, icon]] of Object.entries(labels)) {
    const route = choices[name];
    if (!route) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'route-option';
    button.setAttribute('aria-pressed', String(selected === name));
    const symbol = document.createElement('span'); symbol.className = 'route-symbol'; symbol.textContent = icon;
    const info = document.createElement('span');
    const title = document.createElement('span'); title.className = 'route-name'; title.textContent = label;
    const meta = document.createElement('span'); meta.className = 'route-meta'; meta.textContent = `${durationText(total(route, 'duration'))}  ·  ${distanceText(total(route, 'distance'))}`;
    info.append(title, document.createElement('br'), meta);
    const score = document.createElement('span'); score.className = 'route-score'; score.textContent = route.safety.score;
    const caption = document.createElement('small'); caption.textContent = 'safety score'; score.append(caption);
    button.append(symbol, info, score);
    button.addEventListener('click', () => { selected = name; stepIndex = 0; renderRoutes(); });
    options.append(button);
  }
  const route = choices[selected];
  if (!route) return;
  $('score-badge').textContent = `${route.safety.score} / 100`;
  $('score-details').replaceChildren(...route.safety.details.map(detail => {
    const row = document.createElement('div'); row.className = 'factor';
    const description = document.createElement('div');
    const label = document.createElement('strong'); label.textContent = detail.label;
    const text = document.createElement('span'); text.textContent = detail.text;
    const points = document.createElement('b'); points.textContent = `${detail.points} / ${detail.max}`;
    description.append(label, text); row.append(description, points); return row;
  }));
  lines.forEach(line => line.setMap(null)); lines = [];
  markers.forEach(marker => marker.setMap(null)); markers = [];
  routes.forEach(candidate => {
    const active = candidate === route;
    const line = new google.maps.Polyline({ map, path: candidate.overview_path, strokeColor: active ? '#2456db' : '#889ab9', strokeOpacity: active ? 0.95 : 0.7, strokeWeight: active ? 7 : 5, zIndex: active ? 2 : 1 });
    line.addListener('click', () => {
      const preference = Object.keys(choices).find(name => choices[name] === candidate);
      if (preference) { selected = preference; stepIndex = 0; renderRoutes(); }
    });
    lines.push(line);
  });
  const first = route.legs[0], last = route.legs.at(-1);
  for (const [position, label] of [[first.start_location, 'A'], [last.end_location, 'B']]) markers.push(new google.maps.Marker({ map, position, label, title: label === 'A' ? 'Route start' : 'Destination' }));
  if (fit && route.bounds) map.fitBounds(route.bounds);
  renderSteps();
}

function renderSteps() {
  const route = choices[selected];
  if (!route) return;
  $('steps').replaceChildren(...routeSteps(route).map((step, index) => {
    const li = document.createElement('li');
    li.textContent = `${textOnly(step.instructions)}${step.distance?.text ? ` · ${step.distance.text}` : ''}`;
    if (index === stepIndex) { li.className = 'current'; li.setAttribute('aria-current', 'step'); }
    return li;
  }));
}

function consent() {
  return new Promise(resolve => {
    const dialog = $('consent');
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'allow'), { once: true });
    dialog.returnValue = 'cancel';
    dialog.showModal();
  });
}
function locationError(error) {
  message(error.code === 1 ? 'Location permission denied. Enable location access in your browser settings or enter an address.' : error.code === 2 ? 'Your location is unavailable. Try again or enter an address.' : 'Location request timed out. Try again.');
}
async function useLocation() {
  if (!navigator.geolocation) { message('Your browser does not support location services.'); return; }
  if (!await consent()) return;
  navigator.geolocation.getCurrentPosition(position => {
    currentPosition = { lat: position.coords.latitude, lng: position.coords.longitude };
    $('origin').value = `${currentPosition.lat}, ${currentPosition.lng}`;
    if (map) { map.panTo(currentPosition); map.setZoom(15); }
    message('Current location set as your starting point.');
  }, locationError, { enableHighAccuracy: true, timeout: 15000 });
}
function stopTracking() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  locationMarker?.setMap(null); locationMarker = null;
  accuracyCircle?.setMap(null); accuracyCircle = null;
  $('track').querySelector('span').textContent = 'Start live tracking';
  $('follow').disabled = true;
}
async function toggleTracking() {
  if (watchId !== null) { stopTracking(); message('Live tracking stopped.'); return; }
  if (!map) { message('The map is not ready. Check your API key and connection.'); return; }
  if (!navigator.geolocation) { message('Your browser does not support location services.'); return; }
  if (!await consent()) return;
  $('track').querySelector('span').textContent = 'Stop tracking';
  $('follow').disabled = false;
  watchId = navigator.geolocation.watchPosition(updatePosition, error => { locationError(error); if (error.code === 1) stopTracking(); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
function updatePosition(position) {
  const { latitude, longitude, accuracy, heading } = position.coords;
  currentPosition = { lat: latitude, lng: longitude };
  const icon = { path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW, scale: 6, fillColor: '#2456db', fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 2, rotation: Number.isFinite(heading) ? heading : 0 };
  if (!locationMarker) locationMarker = new google.maps.Marker({ map, position: currentPosition, icon, title: 'Your location' });
  else { locationMarker.setPosition(currentPosition); locationMarker.setIcon(icon); }
  if (!accuracyCircle) accuracyCircle = new google.maps.Circle({ map, center: currentPosition, radius: accuracy, fillColor: '#2456db', fillOpacity: 0.15, strokeColor: '#2456db', strokeOpacity: 0.4, strokeWeight: 1 });
  else { accuracyCircle.setCenter(currentPosition); accuracyCircle.setRadius(accuracy); }
  if (following) map.panTo(currentPosition);
  const route = choices[selected];
  if (!route) return;
  const steps = routeSteps(route);
  const next = nearestStepIndex(currentPosition, steps, stepIndex);
  if (next > stepIndex) {
    stepIndex = next; renderSteps();
    if ($('voice').checked && 'speechSynthesis' in window && steps[next]) {
      speechSynthesis.cancel();
      speechSynthesis.speak(new SpeechSynthesisUtterance(textOnly(steps[next].instructions)));
    }
  }
  offRouteCount = isOffRoute(currentPosition, route.overview_path, accuracy) ? offRouteCount + 1 : 0;
  if (offRouteCount >= 3 && Date.now() - lastReroute > 30000 && !loading) {
    lastReroute = Date.now(); offRouteCount = 0;
    requestRoutes(currentPosition, { fit: false });
  }
}

function savedPlaces() {
  try { const places = JSON.parse(localStorage.getItem('saferoute-places') || '[]'); return Array.isArray(places) ? places.filter(item => typeof item === 'string') : []; } catch { return []; }
}
function refreshSaved() {
  const places = savedPlaces();
  $('saved-row').hidden = !places.length;
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Choose a saved place';
  $('saved').replaceChildren(placeholder, ...places.map(place => { const option = document.createElement('option'); option.value = place; option.textContent = place; return option; }));
}
function writeSaved(places) {
  try { localStorage.setItem('saferoute-places', JSON.stringify(places)); refreshSaved(); } catch { message('Saved places are unavailable in this browser.'); }
}
$('route-form').addEventListener('submit', event => {
  event.preventDefault();
  const origin = $('origin').value.trim();
  if (externalMaps) {
    const destination = $('destination').value.trim();
    if (!origin || !destination) return message('Enter both locations.');
    const params = new URLSearchParams({
      api: '1', origin, destination, travelmode: $('mode').value.toLowerCase()
    });
    window.open('https://www.google.com/maps/dir/?' + params, '_blank', 'noopener,noreferrer');
    return;
  }
  const currentLabel = currentPosition && `${currentPosition.lat}, ${currentPosition.lng}`;
  requestRoutes(origin === currentLabel ? currentPosition : origin);
});
$('locate').addEventListener('click', useLocation);
$('track').addEventListener('click', toggleTracking);
$('follow').addEventListener('click', () => { following = !following; $('follow').setAttribute('aria-pressed', String(following)); $('follow').querySelector('span').textContent = following ? 'Following' : 'Follow paused'; if (following && currentPosition) map.panTo(currentPosition); });
$('theme').addEventListener('click', () => { if (!map) return; dark = !dark; map.setOptions({ styles: dark ? darkStyle : [] }); $('theme').setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} map`); });
$('save-place').addEventListener('click', () => { const place = $('destination').value.trim(); if (!place) { message('Enter a destination to save.'); return; } writeSaved([...new Set([...savedPlaces(), place])]); message('Destination saved on this device.'); });
$('saved').addEventListener('change', () => { if ($('saved').value) $('destination').value = $('saved').value; });
$('remove-place').addEventListener('click', () => { if ($('saved').value) writeSaved(savedPlaces().filter(place => place !== $('saved').value)); });
window.addEventListener('offline', () => message('You are offline. Reconnect to update routes.'));
window.addEventListener('online', () => message('Connection restored.'));
setInterval(() => {
  if (!routes.length || loading || !navigator.onLine) return;
  const origin = $('origin').value.trim();
  const currentLabel = currentPosition && `${currentPosition.lat}, ${currentPosition.lng}`;
  requestRoutes(currentPosition && (watchId !== null || origin === currentLabel) ? currentPosition : origin, { fit: false, quiet: true });
}, 120000);
refreshSaved();
