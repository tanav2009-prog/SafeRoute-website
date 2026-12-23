export const DARK_MAP_STYLE: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#1d2433' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1d2433' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#a9b4c8' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2e3a52' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#44557a' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0f1624' }] },
  { featureType: 'poi', stylers: [{ visibility: 'simplified' }] },
  { featureType: 'transit', stylers: [{ visibility: 'simplified' }] },
];
