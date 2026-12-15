// Builds the site in dist/: downloads the council's CCTV records, cleans and checks them,
// fetches Leaflet, and writes the page, its assets and data/. Any failed check stops the
// build with an error, so Render keeps the previous deploy live.
import {mkdir, copyFile, writeFile, readFile, rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

export const ENDPOINT = 'https://maps164.nottinghamcity.gov.uk/server/rest/services/OpenData/OpenData/MapServer/32/query';
export const SOURCE = 'https://geoportal-nottmcitycouncil.opendata.arcgis.com/datasets/df2bf0314b184b449ff595df02e320cf/explore';
const FIELDS = 'OBJECTID,LOCATION,TYPE_DESC,CONTROL_RM,DISTRICT';

// Camera types as the council records them, and how the site shows them. A type not
// listed here fails the build, so the filter never shows a type nobody has looked at.
export const TYPES = {
  'Public Open Space (Fixed)': {label: 'Public space', camera: true},
  'Traffic Control Cameras': {label: 'Traffic', camera: true},
  'SPEC Cameras': {label: 'Average speed (SPECS)', camera: true},
  'Truvelo Speed Camera': {label: 'Speed (Truvelo)', camera: true},
  'Red Light Camera': {label: 'Red light', camera: true},
  'ANPR - Number Plates': {label: 'Number plate (ANPR)', camera: true},
  'NCH Housing': {label: 'Housing', camera: true},
  'Reployable - Camera Present': {label: 'Redeployable', camera: true},
  'Redeployable - No Camera': {label: 'Empty redeployable mount', camera: false},
  'Not specified': {label: 'Type not recorded', camera: true},
};

// Leaflet 1.9.4, checked against the same hashes the original page used from the CDN.
const LEAFLET = {
  'leaflet.js': ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='],
  'leaflet.css': ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='],
};

// The build fails below these, or outside this box (Nottinghamshire, with a margin).
export const MIN_RECORDS = 900, MIN_CITY = 400;
const BOX = {south: 52.7, north: 53.55, west: -1.5, east: -0.6};

export class BuildError extends Error {}

/** The control room as the council's free-text field gives it, tidied: about 25 spellings of five places. */
export function controlRoom(raw) {
  const s = String(raw ?? '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s === 'none') return {room: null};
  if (s.includes('police')) return {room: 'Nottinghamshire Police'};
  if (s.includes('loxley')) return {room: 'City council traffic control (Loxley House)'};
  if (s.includes('mansfield')) return {room: 'Mansfield District Council'};
  // The Woodlands is the city council's CCTV control room; the data also calls it
  // "Nottingham Control Centre" (one record says "Nottingham Control Centre-The Woodlands").
  if (s.includes('woodlands') || /^ncc\b/.test(s) || /^not\w* (control|city council)\b/.test(s)) {
    return {room: 'City council CCTV control room (The Woodlands)'};
  }
  return {room: String(raw).trim(), unknown: true};
}

export function area(district) {
  const d = String(district ?? '').trim();
  if (/^city of nottingham$/i.test(d)) return 'Nottingham';
  return d.replace(/ District$/i, '').replace(/ And /g, ' and ') || null;
}

/** Turns the council's GeoJSON features into the records the page reads. */
export function clean(features) {
  const problems = [], warnings = [], seen = new Set(), records = [];
  for (const f of features) {
    const p = f?.properties ?? {};
    const id = p.OBJECTID ?? f?.id;
    const [lon, lat] = f?.geometry?.type === 'Point' ? f.geometry.coordinates ?? [] : [];
    if (id == null) { problems.push('a record has no OBJECTID'); continue; }
    if (seen.has(String(id))) { problems.push(`record ${id} appears twice`); continue; }
    seen.add(String(id));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) { problems.push(`record ${id} has no point location`); continue; }
    if (lat < BOX.south || lat > BOX.north || lon < BOX.west || lon > BOX.east) {
      problems.push(`record ${id} is outside Nottinghamshire (${lat}, ${lon})`);
      continue;
    }
    const rawType = String(p.TYPE_DESC ?? '').trim();
    const type = TYPES[rawType];
    if (!type) { problems.push(`record ${id} has an unknown camera type "${rawType}"`); continue; }
    const {room, unknown} = controlRoom(p.CONTROL_RM);
    if (unknown) warnings.push(`record ${id}: control room "${room}" shown as written`);
    const name = String(p.LOCATION ?? '').trim();
    records.push({
      id, lat: +lat.toFixed(6), lon: +lon.toFixed(6),
      name: name || (type.camera ? `${type.label} camera` : type.label), named: Boolean(name),
      type: type.label, camera: type.camera, room, area: area(p.DISTRICT),
    });
  }
  return {records, problems, warnings};
}

/** Every check that should stop the build; returns the list of failures. */
export function check(records, problems) {
  const failed = [...problems];
  if (records.length < MIN_RECORDS) failed.push(`only ${records.length} usable records (need ${MIN_RECORDS})`);
  const city = records.filter(r => r.area === 'Nottingham').length;
  if (city < MIN_CITY) failed.push(`only ${city} records in the city of Nottingham (need ${MIN_CITY})`);
  return failed;
}

/** Downloads every record from the council's ArcGIS layer, in pages of 1,000. */
export async function download(fetcher = fetch) {
  const all = [], pageSize = 1000;
  for (let offset = 0; ; ) {
    if (offset >= 100000) throw new BuildError('Council pagination safety limit reached');
    const params = new URLSearchParams({
      where: '1=1', outFields: FIELDS, returnGeometry: 'true', outSR: '4326', f: 'geojson',
      orderByFields: 'OBJECTID ASC', resultOffset: String(offset), resultRecordCount: String(pageSize),
    });
    const r = await fetcher(`${ENDPOINT}?${params}`, {signal: AbortSignal.timeout(30000)});
    if (!r.ok) throw new BuildError(`Council API HTTP ${r.status}`);
    const d = await r.json();
    if (d.error) throw new BuildError(`Council API error: ${d.error.message || 'unknown'}`);
    if (d.type !== 'FeatureCollection' || !Array.isArray(d.features)) throw new BuildError('Unexpected council response');
    all.push(...d.features);
    offset += d.features.length;
    const more = d.exceededTransferLimit === true || d.properties?.exceededTransferLimit === true;
    if (!d.features.length || (!more && d.features.length < pageSize)) break;
  }
  return all;
}

async function fetchChecked(url, integrity) {
  const r = await fetch(url, {signal: AbortSignal.timeout(30000)});
  if (!r.ok) throw new BuildError(`${url}: HTTP ${r.status}`);
  const body = Buffer.from(await r.arrayBuffer());
  const hash = 'sha256-' + createHash('sha256').update(body).digest('base64');
  if (hash !== integrity) throw new BuildError(`${url} does not match its expected hash`);
  return body;
}

export async function build({root = new URL('../', import.meta.url), fetcher = fetch} = {}) {
  const dist = new URL('dist/', root);
  const retrievedAt = new Date().toISOString();
  const {records, problems, warnings} = clean(await download(fetcher));
  for (const w of warnings) console.warn('Warning:', w);
  const failed = check(records, problems);
  if (failed.length) {
    const shown = failed.slice(0, 40).concat(failed.length > 40 ? [`... and ${failed.length - 40} more`] : []);
    throw new BuildError('Build checks failed:\n  ' + shown.join('\n  '));
  }
  await rm(dist, {recursive: true, force: true});
  await mkdir(new URL('data/', dist), {recursive: true});
  await mkdir(new URL('vendor/', dist), {recursive: true});
  for (const [name, [url, integrity]] of Object.entries(LEAFLET)) {
    await writeFile(new URL(`vendor/${name}`, dist), await fetchChecked(url, integrity));
  }
  for (const f of ['index.html', 'style.css', 'app.js', 'data.js', 'icon.svg']) await copyFile(new URL(f, root), new URL(f, dist));
  const sw = await readFile(new URL('sw.js', root), 'utf8');
  await writeFile(new URL('sw.js', dist), sw.replace("'civic-lens-__VERSION__'", `'civic-lens-${retrievedAt}'`));
  await writeFile(new URL('data/cameras.json', dist), JSON.stringify({records}));
  const cameras = records.filter(r => r.camera).length;
  await writeFile(new URL('data/meta.json', dist), JSON.stringify({
    retrieved_at: retrievedAt, records: records.length, cameras, source: SOURCE,
  }));
  console.log(`Wrote ${records.length} records (${cameras} cameras, ${records.length - cameras} empty mounts), retrieved ${retrievedAt}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  build().catch(e => {
    console.error(e instanceof BuildError ? `BUILD FAILED: ${e.message}` : e);
    process.exit(1);
  });
}
