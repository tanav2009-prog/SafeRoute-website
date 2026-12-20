const R = 6371000;
const radians = degrees => degrees * Math.PI / 180;
const coordinate = (point, key) => typeof point[key] === 'function' ? point[key]() : point[key];

export function distanceToSegment(point, start, end) {
  const lat = radians(coordinate(point, 'lat'));
  const project = p => ({
    x: R * radians(coordinate(p, 'lng') - coordinate(point, 'lng')) * Math.cos(lat),
    y: R * radians(coordinate(p, 'lat') - coordinate(point, 'lat'))
  });
  const a = project(start);
  const b = project(end);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / length)) : 0;
  return Math.hypot(a.x + t * dx, a.y + t * dy);
}

export function distanceToPath(point, path) {
  if (!path?.length) return Infinity;
  if (path.length === 1) return distanceToSegment(point, path[0], path[0]);
  let minimum = Infinity;
  for (let i = 1; i < path.length; i++) minimum = Math.min(minimum, distanceToSegment(point, path[i - 1], path[i]));
  return minimum;
}

export function isOffRoute(point, path, accuracy = 0, threshold = 60) {
  return distanceToPath(point, path) > threshold + Math.max(0, accuracy || 0);
}

export function nearestStepIndex(point, steps, currentIndex = 0) {
  let bestIndex = currentIndex;
  let best = Infinity;
  for (let i = currentIndex; i < steps.length; i++) {
    const path = steps[i].path?.length ? steps[i].path : [steps[i].start_location, steps[i].end_location].filter(Boolean);
    const distance = distanceToPath(point, path);
    if (distance < best) {
      best = distance;
      bestIndex = i;
    }
  }
  return bestIndex;
}
