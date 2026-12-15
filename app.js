import {nearby, formatDistance, inCategory} from './data.js';

const $ = id => document.getElementById(id), centre = [52.9536, -1.149];
// Remembered on this device only: a point picked on the map (never your own location),
// the radius, the camera type, and whether to find your location automatically.
const store = {
  get(k) { try { return localStorage.getItem('civiclens.' + k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem('civiclens.' + k) : localStorage.setItem('civiclens.' + k, v); } catch {} },
};
let origin = centre, mode = 'centre', accuracy = null, records = null, map, markers, originLayer;
const L = window.L;
if (L) {
  map = L.map('map').setView(centre, 14);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  markers = L.layerGroup().addTo(map);
  originLayer = L.layerGroup().addTo(map);
  map.on('click', e => { store.set('locate', '0'); $('location-status').textContent = ''; setOrigin([e.latlng.lat, e.latlng.lng], 'manual'); });
} else {
  $('map-status').hidden = false;
  $('map-status').textContent = 'The map could not load. The nearby list still works.';
}

const LABELS = {
  device: 'Using your current location.',
  manual: 'Using your selected point on the map.',
  saved: 'Using the point you chose last time.',
  centre: 'Exploring Nottingham city centre. Use your location or select a point on the map.',
};
function setOrigin(point, kind, acc = null) {
  origin = point; mode = kind === 'saved' ? 'manual' : kind; accuracy = acc;
  $('origin-label').textContent = LABELS[kind];
  if (kind === 'manual') store.set('point', JSON.stringify(point.map(x => +x.toFixed(5))));
  if (kind === 'centre') store.set('point', null);
  if (map) map.setView(origin, Math.max(map.getZoom(), 14));
  render();
}

function render() {
  const radius = Number($('radius').value), category = $('category').value || 'cameras';
  if (map) {
    originLayer.clearLayers();
    L.circle(origin, {radius, color: '#3278d3', weight: 1, fillOpacity: .035, interactive: false}).addTo(originLayer);
    L.circleMarker(origin, {radius: 7, color: '#fff', weight: 2, fillColor: mode === 'device' ? '#3278d3' : '#788b86', fillOpacity: 1, interactive: false}).addTo(originLayer);
    if (accuracy != null) L.circle(origin, {radius: accuracy, color: '#3278d3', weight: 1, fillOpacity: .12, interactive: false}).addTo(originLayer);
    markers.clearLayers();
  }
  if (!records) return;
  const hits = nearby(records, origin, radius, category);
  const noun = category === 'mounts' ? ['empty mount', 'empty mounts'] : ['published camera', 'published cameras'];
  $('count').textContent = `${hits.length} ${hits.length === 1 ? noun[0] : noun[1]}`;
  $('dataset-count').textContent = `${records.filter(r => inCategory(r, category)).length.toLocaleString('en-GB')} in total`;
  $('results').replaceChildren();
  if (!hits.length) {
    const li = document.createElement('li');
    li.textContent = 'No matching published records within this radius. Try a larger radius or another area.';
    $('results').append(li);
  }
  for (const {record: r, distance} of hits) {
    const details = [r.named ? r.type : null, r.room ?? 'Control room not recorded', r.area !== 'Nottingham' ? r.area : null,
      r.named ? null : 'No location name published'].filter(Boolean).join(' · ');
    let marker;
    if (map) {
      const popup = document.createElement('div'), name = document.createElement('strong'), detail = document.createElement('p');
      name.textContent = r.name; detail.textContent = details; popup.append(name, detail);
      const style = r.camera ? {fillColor: '#173f39', color: '#fff', weight: 1.5} : {fillColor: '#fff', color: '#173f39', weight: 2.5};
      marker = L.circleMarker([r.lat, r.lon], {radius: 7, fillOpacity: 1, ...style}).bindPopup(popup).addTo(markers);
    }
    const li = document.createElement('li'), button = document.createElement('button'), title = document.createElement('strong'),
      dist = document.createElement('span'), meta = document.createElement('small');
    button.className = 'result'; title.textContent = r.name; dist.className = 'distance'; dist.textContent = formatDistance(distance);
    meta.textContent = details; button.append(title, dist, meta);
    if (map) button.addEventListener('click', () => { map.setView([r.lat, r.lon], Math.max(map.getZoom(), 16)); marker.openPopup(); });
    else button.disabled = true;
    li.append(button); $('results').append(li);
  }
}

async function load() {
  records = null; $('count').textContent = 'Loading records…'; $('dataset-count').textContent = '';
  $('data-status').textContent = 'Loading the council’s camera records…'; $('retry').hidden = true; $('results').replaceChildren();
  try {
    const [r, m] = await Promise.all([fetch('data/cameras.json'), fetch('data/meta.json').catch(() => null)]);
    if (!r.ok) throw Error(`Camera records unavailable (${r.status})`);
    const d = await r.json();
    if (!Array.isArray(d.records) || !d.records.length) throw Error('No camera records');
    const meta = m?.ok ? await m.json() : null;
    records = d.records;
    const counts = {};
    for (const x of records) if (x.camera) counts[x.type] = (counts[x.type] || 0) + 1;
    const types = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    $('category').replaceChildren(new Option('All cameras', 'cameras'), ...types.map(t => new Option(t, t)), new Option('Empty redeployable mounts', 'mounts'));
    const saved = store.get('category');
    if (saved && [...$('category').options].some(o => o.value === saved)) $('category').value = saved;
    const stamp = new Date(meta?.retrieved_at);
    $('data-status').textContent = Number.isNaN(stamp.getTime()) ? 'Council open data. Not a live camera feed.'
      : `Council data retrieved ${stamp.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'})}. Not a live camera feed.`;
    render();
  } catch (e) {
    $('count').textContent = 'Data unavailable';
    $('data-status').textContent = 'Couldn’t load the camera records. Check your connection and tap Retry.';
    $('retry').hidden = false;
    console.warn(e);
  }
}

async function autoLocate() {
  if (!navigator.geolocation) return false;
  try {
    const p = await navigator.permissions.query({name: 'geolocation'});
    if (p.state === 'granted') return true;
    if (p.state === 'denied') return false;
  } catch {}
  return store.get('locate') === '1';
}
function locate(auto) {
  if (!navigator.geolocation) { $('location-status').textContent = 'Location is not available in this browser. Select a point on the map instead.'; return; }
  $('location-status').textContent = 'Finding your location…'; $('locate').disabled = true;
  navigator.geolocation.getCurrentPosition(p => {
    $('locate').disabled = false; store.set('locate', '1');
    $('location-status').textContent = `Estimated location accuracy: ±${Math.round(p.coords.accuracy)} m.`;
    setOrigin([p.coords.latitude, p.coords.longitude], 'device', p.coords.accuracy);
  }, e => {
    $('locate').disabled = false;
    if (e.code === 1) store.set('locate', '0');
    $('location-status').textContent = auto ? 'Couldn’t find your location. Tap “Use my location” to try again.'
      : e.code === 1 ? 'Location permission unavailable. Allow location for this site, or select a map point.'
      : 'Could not obtain a location. Select a map point instead.';
  }, {enableHighAccuracy: true, timeout: 15000, maximumAge: 30000});
}

$('locate').addEventListener('click', () => locate(false));
$('reset').addEventListener('click', () => { store.set('locate', '0'); $('location-status').textContent = ''; setOrigin(centre, 'centre'); });
$('radius').addEventListener('change', () => {
  store.set('radius', $('radius').value); render();
  if (map) map.fitBounds(L.latLng(origin).toBounds(2 * Number($('radius').value)), {padding: [15, 15], maxZoom: 16});
});
$('category').addEventListener('change', () => { store.set('category', $('category').value); render(); });
$('retry').addEventListener('click', load);

const savedRadius = store.get('radius');
if (savedRadius && [...$('radius').options].some(o => o.value === savedRadius)) $('radius').value = savedRadius;
try {
  const point = JSON.parse(store.get('point'));
  if (Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)) setOrigin(point, 'saved');
  else render();
} catch { render(); }
load();
autoLocate().then(yes => { if (yes) locate(true); });
if (location.protocol !== 'file:' && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
