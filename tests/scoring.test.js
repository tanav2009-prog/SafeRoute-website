import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreRoute, chooseRoutes } from '../scoring.js';

const route = (instruction, maneuver = '', duration = 600) => ({
  legs: [{ duration: { value: duration }, steps: [{ instructions: instruction, maneuver, distance: { value: 1000 } }] }],
  overview_path: []
});

test('major roads, daytime, and fewer incidents and turns improve the score', () => {
  const clear = { count: () => 0 };
  const incidents = { count: () => 3 };
  const highway = scoreRoute(route('Take the highway'), { hour: 12, incidentSource: clear });
  const sideStreet = scoreRoute(route('Turn left onto a side street', 'turn-left'), { hour: 22, incidentSource: incidents });
  assert.equal(highway.score, 100);
  assert.ok(highway.score > sideStreet.score);
  assert.match(sideStreet.details[1].text, /Nighttime/);
  assert.match(sideStreet.details[2].text, /3 simulated/);
});

test('weights are configurable and score is bounded', () => {
  const result = scoreRoute(route('Turn right', 'turn-right'), { hour: 12, incidentSource: { count: () => 50 }, weights: { road: 0, lighting: 0, incidents: 100, complexity: 0 } });
  assert.equal(result.score, 0);
});

test('selects alternatives using traffic duration and safety', () => {
  const fast = { ...route('Continue', '', 500), safety: { score: 50 } };
  fast.legs[0].duration_in_traffic = { value: 900 };
  const safe = { ...route('Continue', '', 600), safety: { score: 95 } };
  assert.equal(chooseRoutes([fast, safe]).fastest, safe);
  assert.equal(chooseRoutes([fast, safe]).safest, safe);
  assert.equal(chooseRoutes([fast, safe]).balanced, safe);
  assert.deepEqual(chooseRoutes([]), {});
});
