# Civic Lens — Nottingham

Live at https://civic-lens-6wg9.onrender.com.

A small map of Nottingham's published public CCTV records: find the cameras near you or near any point on the map, by radius and camera type. A static site: the council's records are downloaded, tidied and checked at build time, and the page does everything else in the browser. No accounts, analytics or backend.

Built the same way as NextTram Nottingham: build-time data with checks that fail the build, a service worker for offline use, and a scheduled rebuild.

## How it works

`scripts/build.mjs` (Node 20+, no dependencies) runs on every deploy and writes `dist/`:

- **Records:** downloads every record from the council's ArcGIS layer (MapServer layer 32, in WGS84, 1,000 at a time) and writes `data/cameras.json`. For each record it keeps the location name, camera type, control room and area:
  - **Names:** speed, red light and number plate cameras have no location name in the council data (92 records on 15 Dec 2026), so they're named by type, such as "Red light camera", and marked "No location name published".
  - **Types:** the council's types get plain labels ("SPEC Cameras" becomes "Average speed (SPECS)"). "Redeployable - No Camera" records are places where a movable camera can be fitted but none is: they're shown as "Empty redeployable mounts", hollow on the map, separate from the cameras and not counted as cameras.
  - **Control rooms:** the council's free-text field has about 25 spellings of five places, tidied to the city council's CCTV control room (The Woodlands, also recorded as "Nottingham Control Centre"), city council traffic control (Loxley House), Nottinghamshire Police and Mansfield District Council. Blank, "None" and "0" become "Control room not recorded". A spelling the build doesn't recognise is shown as written, with a warning in the build log.
  - **Areas:** about half the records are elsewhere in Nottinghamshire; the area is shown for those.
- **Leaflet:** downloads Leaflet 1.9.4 and checks it against fixed hashes, so the page loads it from this site rather than a CDN.
- **Checks:** the build fails, leaving the previous deploy live, if:
  - the council API errors or returns something unexpected;
  - there are fewer than 900 usable records, or fewer than 400 in the city;
  - a record has no point, a repeated ID, a location outside Nottinghamshire, or a camera type not listed in `TYPES` in `scripts/build.mjs` (add new types there, with a label).
- **Also written:** `data/meta.json` (when the records were retrieved, and counts) and `sw.js`, stamped with a version for each build.

The page (`index.html`, `app.js`) reads only this site's own files; the only other requests are OpenStreetMap's map tiles. `sw.js` caches the page, Leaflet and the records, so after one visit the site opens instantly and the list works with no signal (the map tiles need a connection).

The page remembers, on this device only, a point picked on the map (never the device's own location), the radius and camera type, and whether to find the location automatically. On the next visit it finds the location if location is allowed or was used last time; picking a point on the map, refusing location or "Reset to city centre" turns that off until "Use my location" is tapped again.

## Build and run locally

```sh
npm test         # cleaning, checks, paging and distance, on synthetic records
npm run build    # downloads the council records and Leaflet into dist/
npm start -- dist
```

Then open http://localhost:8080.

## Hosting on Render

A Render static site (`civic-lens`, deploying `main` automatically): build command `npm run build`, publish directory `dist` (also described in `render.yaml`, with headers that revalidate `data/*` and `sw.js` on every visit).

`.github/workflows/weekly-rebuild.yml` calls the site's Render deploy hook every Monday at 04:41 UTC, so the site picks up the council's changes within a week. It needs the hook URL as the `RENDER_DEPLOY_HOOK` repository secret.

## Checked against the real data (15 Dec 2026)

The build downloaded 1,058 records: 1,026 cameras and 32 empty mounts, 538 of them in the city. Every camera type and control room spelling was recognised. Tested in phone-sized and desktop browsers: automatic location, map selection, radius and type filters, the remembered point, radius and type, and the list offline after one visit.

## Sources and limitations

- [Council dataset](https://geoportal-nottmcitycouncil.opendata.arcgis.com/datasets/df2bf0314b184b449ff595df02e320cf/explore) and [REST layer](https://maps164.nottinghamcity.gov.uk/server/rest/services/OpenData/OpenData/MapServer/32), under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Contains OS data © Crown copyright and database right.
- [Council data hub and terms](https://www.nottinghamcity.gov.uk/your-council/about-the-council/access-to-information/nottingham-data-hub/); [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

This site shows the council's official records only. For cameras volunteers have mapped in OpenStreetMap, including private ones, the page links to [Surveillance under Surveillance](https://sunders.uber.space/) and to [MapComplete](https://mapcomplete.org/surveillance) for adding missing cameras, rather than duplicating them here.

Records are not live feeds, operating status, coverage or viewing direction. Absence of records is not absence of surveillance. Distances are straight-line. Every record's creation date is in 2024, so the data may lag changes on the ground. If the site gets significant traffic, use a suitable tile provider rather than overloading OpenStreetMap's community tile service.
