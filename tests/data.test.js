import test from 'node:test';
import assert from 'node:assert/strict';
import {distanceMetres, nearby, formatDistance} from '../data.js';

const rec = (id, lat, type = 'Public space', camera = true) => ({id, lat, lon: -1, name: 'Test', named: true, type, camera, room: null, area: 'Nottingham'});

test('distance and formatting', () => {
  assert.equal(distanceMetres([52, -1], [52, -1]), 0);
  assert.ok(Math.abs(distanceMetres([52, -1], [52.01, -1]) - 1112) < 2);
  assert.equal(formatDistance(1500), '1.5 km');
  assert.equal(formatDistance(249.6), '250 m');
});

test('nearby filters by radius and category, nearest first', () => {
  const records = [rec(2, 52.002), rec(1, 52.001), rec(3, 53), rec(4, 52.0005, 'Traffic'), rec(5, 52.0003, 'Empty redeployable mount', false)];
  assert.deepEqual(nearby(records, [52, -1], 500).map(x => x.record.id), [4, 1, 2]);
  assert.deepEqual(nearby(records, [52, -1], 500, 'Public space').map(x => x.record.id), [1, 2]);
  assert.deepEqual(nearby(records, [52, -1], 500, 'mounts').map(x => x.record.id), [5]);
});
