// Shared by the page and the tests: distances and the nearby filter.

/** Which records a category shows: 'cameras' (every camera), 'mounts' (empty mounts), or one type's label. */
export function inCategory(record, category) {
  if (category === 'cameras') return record.camera;
  if (category === 'mounts') return !record.camera;
  return record.type === category;
}

export function distanceMetres(a, b) {
  const rad = x => x * Math.PI / 180;
  const dlat = rad(b[0] - a[0]), dlng = rad(b[1] - a[1]);
  const h = Math.sin(dlat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dlng / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

/** Records in the category within radius metres of origin [lat, lon], nearest first. */
export function nearby(records, origin, radius, category = 'cameras') {
  return records
    .filter(r => inCategory(r, category))
    .map(r => ({record: r, distance: distanceMetres(origin, [r.lat, r.lon])}))
    .filter(x => x.distance <= radius)
    .sort((a, b) => a.distance - b.distance);
}

export function formatDistance(m) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}
