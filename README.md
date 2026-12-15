# Civic Lens — Nottingham

A small independent civic transparency map using Nottingham City Council's published CCTV point records. No accounts, analytics or backend. Device location is requested only after pressing the location button. The map also works with a manually selected point. Map tiles/CDN/hosting providers receive ordinary network requests; tiles can disclose the approximate map viewport.

## Deploy to Render

1. Create a new GitHub repository (e.g. `civic-lens`) and commit the contents of this folder to its root.
2. In Render, create a Static Site connected to that repo. Build command: `npm run build`; publish directory: `dist`. Alternatively use the included `render.yaml` blueprint. Node 20+ required. HTTPS is needed for location permissions outside localhost.
3. Inspect the build log: it should report the number of downloaded council records. Visit the HTTPS site, try the location button, the radius and category filters and map selection. Confirm that actual records are visible before publicising the site.

The build downloads a GeoJSON snapshot from the documented council ArcGIS MapServer layer 32, paging in blocks of 1,000 and requesting WGS84 geometry. If the build cannot fetch it, it uses `data/cameras.geojson` if you have added a valid council export there, otherwise the site tries the council API directly in the browser (which requires working CORS). Failures display an explicit unavailable state; synthetic test records are never deployed. Redeploy to refresh the snapshot. If providing a manual snapshot, ensure it contains the fields LOCATION, TYPE_DESC, BODY_NAME, DISTRICT and OBJECTID and valid WGS84 GeoJSON point coordinates; set `retrievedAt` to its actual retrieval date in ISO format if known.

## Run locally

```sh
npm test
npm run build
npm start -- dist
```

Open http://localhost:8080. No npm install is required. Leaflet 1.9.4 is loaded from a CDN, and map tiles are provided by OpenStreetMap. The tests exercise distance, filtering, sanitisation and API pagination with synthetic fixtures, not actual council data.

## Sources and limitations

- [Council dataset](https://geoportal-nottmcitycouncil.opendata.arcgis.com/datasets/df2bf0314b184b449ff595df02e320cf/explore)
- [Council REST layer](https://maps164.nottinghamcity.gov.uk/server/rest/services/OpenData/OpenData/MapServer/32)
- [Council data hub and terms](https://www.nottinghamcity.gov.uk/your-council/about-the-council/access-to-information/nottingham-data-hub/)
- [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/)

Verify the specific dataset licence and required attribution before public deployment. Camera records are not live feeds, operating status, coverage or viewing direction. Absence of records is not absence of surveillance. Distances are straight-line. No coverage or avoidance routing is implemented. If the project gets significant traffic, use a suitable tile provider rather than overloading the community tile service.

Development verification: REST layer schema was confirmed, but the live data endpoint could not be accessed from the development environment (network/DNS restrictions). Live API response, dataset equivalence to the portal item, CORS and on-device interaction still require deployment verification.
