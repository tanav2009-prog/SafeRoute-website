import { distanceToPath } from './navigation.js';

// These weights are estimates, not measurements of actual safety.
export const DEFAULT_WEIGHTS = Object.freeze({ road: 25, lighting: 20, incidents: 35, complexity: 20 });

export function scoreRoute(route, { hour = new Date().getHours(), incidentSource = mockIncidentSource, weights = DEFAULT_WEIGHTS } = {}) {
  const steps = route.legs.flatMap(leg => leg.steps || []);
  const distance = steps.reduce((sum, step) => sum + (step.distance?.value || 0), 0);
  const mainDistance = steps.reduce((sum, step) => {
    const text = `${step.instructions || ''} ${step.maneuver || ''}`;
    return sum + (/\b(highway|freeway|motorway|interstate|expressway|ramp|trunk)\b/i.test(text) ? (step.distance?.value || 0) : 0);
  }, 0);
  const mainShare = distance ? mainDistance / distance : 0;
  const turns = steps.filter(step => /turn|ramp|roundabout|fork/i.test(`${step.maneuver || ''} ${step.instructions || ''}`)).length;
  const night = hour < 6 || hour >= 20;
  const incidentCount = Math.max(0, Number(incidentSource.count(route)) || 0);
  const factors = {
    road: 0.45 + 0.55 * mainShare,
    lighting: night ? 0.45 + 0.35 * mainShare : 1,
    incidents: Math.max(0, 1 - incidentCount / 5),
    complexity: Math.max(0, 1 - turns / 20)
  };
  const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);
  const score = totalWeight > 0 ? Math.round(Object.keys(factors).reduce((sum, key) => sum + factors[key] * (weights[key] || 0), 0) / totalWeight * 100) : 0;
  return {
    score: Math.max(0, Math.min(100, score)),
    details: [
      { label: 'Road type', text: `${Math.round(mainShare * 100)}% identified as major roads`, points: Math.round(factors.road * weights.road), max: weights.road },
      { label: 'Lighting & time', text: night ? 'Nighttime estimate; lighting is not measured' : 'Daytime estimate; lighting is not measured', points: Math.round(factors.lighting * weights.lighting), max: weights.lighting },
      { label: 'Incidents', text: `${incidentCount} simulated incidents near route`, points: Math.round(factors.incidents * weights.incidents), max: weights.incidents },
      { label: 'Complexity', text: `${turns} estimated turns and maneuvers`, points: Math.round(factors.complexity * weights.complexity), max: weights.complexity }
    ]
  };
}

// Synthetic points for demonstrating the interface, not actual incidents.
export const mockIncidentSource = {
  points: [{ lat: 37.7749, lng: -122.4194 }, { lat: 40.7128, lng: -74.0060 }],
  count(route) { return this.points.filter(point => distanceToPath(point, route.overview_path) < 150).length; }
};

export function chooseRoutes(routes) {
  if (!routes.length) return {};
  const duration = route => route.legs.reduce((sum, leg) => sum + (leg.duration_in_traffic?.value ?? leg.duration?.value ?? 0), 0);
  const fastest = routes.reduce((a, b) => duration(a) <= duration(b) ? a : b);
  const safest = routes.reduce((a, b) => a.safety.score >= b.safety.score ? a : b);
  const quickest = Math.max(1, duration(fastest));
  const balanced = routes.reduce((a, b) => {
    const value = route => route.safety.score / 100 - 0.5 * (duration(route) / quickest - 1);
    return value(a) >= value(b) ? a : b;
  });
  return { fastest, safest, balanced };
}
