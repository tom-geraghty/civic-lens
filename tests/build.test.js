import test from 'node:test';
import assert from 'node:assert/strict';
import {clean, check, controlRoom, area, download, MIN_RECORDS, MIN_CITY} from '../scripts/build.mjs';

const feature = (id, props = {}, coords = [-1.15, 52.95]) => ({
  type: 'Feature', geometry: {type: 'Point', coordinates: coords},
  properties: {OBJECTID: id, LOCATION: 'Market Square', TYPE_DESC: 'Public Open Space (Fixed)', CONTROL_RM: 'The Woodlands', DISTRICT: 'City Of Nottingham', ...props},
});

test('control room spellings are tidied', () => {
  const woodlands = 'City council CCTV control room (The Woodlands)';
  for (const raw of ['The Woodlands', 'Woodlands CCTV Control Roo', 'Nottingham Control Centre', 'Nottinghsm Control Centre',
    'Notingham control centre', 'NCC', 'NCC Woodlands', 'Nottingham control room', 'Nottingham City Council']) {
    assert.equal(controlRoom(raw).room, woodlands, raw);
  }
  assert.equal(controlRoom('Loxley Hosue').room, 'City council traffic control (Loxley House)');
  assert.equal(controlRoom('Nottinghamshire Police').room, 'Nottinghamshire Police');
  assert.equal(controlRoom('Mansfield District Council').room, 'Mansfield District Council');
  for (const raw of ['', ' ', 'None', '0', null]) assert.equal(controlRoom(raw).room, null);
  assert.deepEqual(controlRoom('Somewhere New'), {room: 'Somewhere New', unknown: true});
});

test('areas read naturally', () => {
  assert.equal(area('City Of Nottingham'), 'Nottingham');
  assert.equal(area('Newark And Sherwood District'), 'Newark and Sherwood');
});

test('records are cleaned: names, types, empty mounts', () => {
  const {records, problems, warnings} = clean([
    feature(1),
    feature(2, {LOCATION: ' ', TYPE_DESC: 'Red Light Camera', CONTROL_RM: 'Nottinghamshire Police'}),
    feature(3, {TYPE_DESC: 'Redeployable - No Camera'}),
    feature(4, {CONTROL_RM: 'Somewhere New'}),
  ]);
  assert.deepEqual(problems, []);
  assert.equal(warnings.length, 1);
  assert.deepEqual(records[0], {id: 1, lat: 52.95, lon: -1.15, name: 'Market Square', named: true, type: 'Public space', camera: true,
    room: 'City council CCTV control room (The Woodlands)', area: 'Nottingham'});
  assert.equal(records[1].name, 'Red light camera');
  assert.equal(records[1].named, false);
  assert.equal(records[2].camera, false);
});

test('bad records are problems', () => {
  const {records, problems} = clean([feature(1), feature(1), feature(2, {TYPE_DESC: 'Laser Eyes'}), feature(3, {}, [2.35, 48.85]),
    {type: 'Feature', geometry: null, properties: {OBJECTID: 4}}]);
  assert.equal(records.length, 1);
  assert.equal(problems.length, 4);
  assert.match(problems.join('\n'), /appears twice[\s\S]*Laser Eyes[\s\S]*outside Nottinghamshire[\s\S]*no point/);
});

test('checks need enough records, and enough in the city', () => {
  const city = Array.from({length: MIN_RECORDS}, (_, i) => clean([feature(i)]).records[0]);
  assert.deepEqual(check(city, []), []);
  assert.match(check(city.slice(1), []).join(), /usable records/);
  const county = city.map((r, i) => i < MIN_CITY - 1 ? r : {...r, area: 'Mansfield'});
  assert.match(check(county, []).join(), /city of Nottingham/);
  assert.match(check(city, ['record 7 appears twice']).join(), /record 7/);
});

test('download pages through the council API in WGS84', async () => {
  let calls = 0;
  const all = await download(async url => {
    const p = new URL(url).searchParams;
    assert.equal(p.get('outSR'), '4326');
    assert.equal(p.get('resultOffset'), String(calls));  // one record per page here
    calls++;
    return {ok: true, json: async () => ({type: 'FeatureCollection', features: [feature(calls)], exceededTransferLimit: calls === 1})};
  });
  assert.equal(all.length, 2);
});

test('API errors fail instead of looking like no records', async () => {
  await assert.rejects(download(async () => ({ok: true, json: async () => ({error: {message: 'Unavailable'}})})), /Unavailable/);
  await assert.rejects(download(async () => ({ok: false, status: 503})), /503/);
});
