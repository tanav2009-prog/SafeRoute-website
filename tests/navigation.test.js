import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceToPath, isOffRoute, nearestStepIndex } from '../navigation.js';

const path = [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.01 }];
test('detects distance from route segments, accounting for GPS accuracy', () => {
  const point = { lat: 0.001, lng: 0.005 };
  assert.ok(distanceToPath(point, path) > 110);
  assert.equal(isOffRoute(point, path, 0), true);
  assert.equal(isOffRoute(point, path, 60), false);
  assert.equal(isOffRoute({ lat: 0, lng: 0.005 }, path), false);
});
test('handles empty paths, point paths, and Google LatLng objects', () => {
  assert.equal(distanceToPath({ lat: 0, lng: 0 }, []), Infinity);
  assert.equal(distanceToPath({ lat: 0, lng: 0 }, [{ lat: () => 0, lng: () => 0 }]), 0);
});
test('advances to the closest remaining step without moving backwards', () => {
  const steps = [{ path }, { path: [{ lat: 0, lng: 0.01 }, { lat: 0, lng: 0.02 }] }];
  assert.equal(nearestStepIndex({ lat: 0, lng: 0.019 }, steps), 1);
  assert.equal(nearestStepIndex({ lat: 0, lng: 0.001 }, steps, 1), 1);
});
