import { useEffect, useRef } from 'react';
import type { ScoredRoute, UserPosition } from '../types';
import { DARK_MAP_STYLE } from '../lib/mapStyles';

interface Props {
  routes: ScoredRoute[];
  selectedIndex: number;
  position: UserPosition | null;
  following: boolean;
  dark: boolean;
  onUserPan: () => void;
}

const SELECTED = '#1a73e8';
const OTHER = '#8a94a6';

export function MapView({ routes, selectedIndex, position, following, dark, onUserPan }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const lines = useRef<google.maps.Polyline[]>([]);
  const endpoints = useRef<google.maps.Marker[]>([]);
  const userMarker = useRef<google.maps.Marker | null>(null);
  const accuracy = useRef<google.maps.Circle | null>(null);
  const panCb = useRef(onUserPan);
  panCb.current = onUserPan;

  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = new google.maps.Map(el.current, {
      center: { lat: 37.7749, lng: -122.4194 },
      zoom: 12,
      disableDefaultUI: false,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      gestureHandling: 'greedy',
    });
    map.current.addListener('dragstart', () => panCb.current());
  }, []);

  function styleLines() {
    lines.current.forEach((l, i) => {
      const sel = i === selectedIndex;
      l.setOptions({
        strokeColor: sel ? SELECTED : OTHER,
        strokeOpacity: sel ? 0.95 : 0.7,
        strokeWeight: sel ? 7 : 5,
        zIndex: sel ? 2 : 1,
      });
    });
  }

  useEffect(() => {
    map.current?.setOptions({ styles: dark ? DARK_MAP_STYLE : null });
  }, [dark]);

  // Draw routes; the selected one is thick and blue, alternatives thin and grey
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    lines.current.forEach((l) => l.setMap(null));
    endpoints.current.forEach((x) => x.setMap(null));
    lines.current = [];
    endpoints.current = [];
    if (routes.length === 0) return;

    routes.forEach((route, i) => {
      lines.current[i] = new google.maps.Polyline({ map: m, path: route.path });
    });
    styleLines();
    const r = routes[selectedIndex] ?? routes[0];
    endpoints.current.push(
      new google.maps.Marker({ map: m, position: r.start, title: 'Origin', label: 'A' }),
      new google.maps.Marker({ map: m, position: r.end, title: 'Destination', label: 'B' }),
    );
    const bounds = new google.maps.LatLngBounds();
    routes.forEach((x) => x.path.forEach((p) => bounds.extend(p)));
    m.fitBounds(bounds, 48);
    // refit only when the set of routes changes, not on every selection change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routes]);

  useEffect(styleLines, [selectedIndex, routes]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!position) {
      userMarker.current?.setMap(null);
      accuracy.current?.setMap(null);
      userMarker.current = null;
      accuracy.current = null;
      return;
    }
    const latLng = { lat: position.lat, lng: position.lng };
    const icon: google.maps.Symbol = {
      path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
      scale: 6,
      rotation: position.heading ?? 0,
      fillColor: '#d93025',
      fillOpacity: 1,
      strokeColor: '#fff',
      strokeWeight: 2,
    };
    if (!userMarker.current) {
      userMarker.current = new google.maps.Marker({ map: m, position: latLng, icon, title: 'Your location', zIndex: 10 });
      accuracy.current = new google.maps.Circle({
        map: m,
        center: latLng,
        radius: position.accuracy,
        strokeColor: '#d93025',
        strokeOpacity: 0.4,
        strokeWeight: 1,
        fillColor: '#d93025',
        fillOpacity: 0.12,
        clickable: false,
      });
    } else {
      userMarker.current.setPosition(latLng);
      userMarker.current.setIcon(icon);
      accuracy.current?.setCenter(latLng);
      accuracy.current?.setRadius(position.accuracy);
    }
    if (following) {
      m.panTo(latLng);
      if ((m.getZoom() ?? 0) < 16) m.setZoom(17);
    }
  }, [position, following]);

  return <div ref={el} className="map" role="application" aria-label="Map" />;
}
