export const ENDPOINT = 'https://maps164.nottinghamcity.gov.uk/server/rest/services/OpenData/OpenData/MapServer/32/query';
export const SOURCE = 'https://geoportal-nottmcitycouncil.opendata.arcgis.com/datasets/df2bf0314b184b449ff595df02e320cf/explore';
const fields = 'OBJECTID,LOCATION,TYPE_DESC,BODY_NAME,DISTRICT';
export function cleanFeatures(features) {
  const seen = new Set();
  return features.flatMap(f => {
    if (f?.geometry?.type !== 'Point') return [];
    const [lng,lat] = f.geometry.coordinates || [];
    if (!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180) return [];
    const p = f.properties || {}; const id = p.OBJECTID ?? f.id ?? `${lng},${lat},${p.LOCATION}`;
    if (seen.has(String(id))) return []; seen.add(String(id));
    return [{type:'Feature',geometry:{type:'Point',coordinates:[lng,lat]},properties:{OBJECTID:id,LOCATION:String(p.LOCATION||'Location not described'),TYPE_DESC:String(p.TYPE_DESC||'Unspecified'),BODY_NAME:String(p.BODY_NAME||'Not specified'),DISTRICT:String(p.DISTRICT||'Not specified')}}];
  });
}
export async function downloadData(fetcher = fetch) {
  const all = []; const seen = new Set(); const pageSize = 1000;
  for(let offset=0;offset<100000;){
    const params = new URLSearchParams({where:'1=1',outFields:fields,returnGeometry:'true',outSR:'4326',f:'geojson',orderByFields:'OBJECTID ASC',resultOffset:String(offset),resultRecordCount:String(pageSize)});
    const r = await fetcher(`${ENDPOINT}?${params}`,{signal:AbortSignal.timeout(20000)});
    if(!r.ok) throw Error(`Council API HTTP ${r.status}`);
    const d = await r.json();
    if(d.error) throw Error(d.error.message || 'Council API error');
    if(d.type!=='FeatureCollection'||!Array.isArray(d.features)) throw Error('Unexpected council response');
    if(!d.features.length) break;
    for(const f of d.features){const id=f.properties?.OBJECTID??f.id; if(id!=null&&seen.has(String(id))) throw Error('Council pagination returned duplicate IDs'); if(id!=null)seen.add(String(id));}
    all.push(...d.features); offset += d.features.length;
    if(d.exceededTransferLimit!==true && d.properties?.exceededTransferLimit!==true && d.features.length<pageSize) break;
    if(offset>=100000) throw Error('Council pagination safety limit reached');
  }
  const features=cleanFeatures(all); if(!features.length) throw Error('No valid camera records returned');
  return {type:'FeatureCollection',features,retrievedAt:new Date().toISOString(),source:SOURCE};
}
export function distanceMetres(a,b){const rad=x=>x*Math.PI/180; const dlat=rad(b[0]-a[0]),dlng=rad(b[1]-a[1]);const h=Math.sin(dlat/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dlng/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.min(1,h)));}
export function nearby(features,origin,radius,category='all'){
  return features.filter(f=>category==='all'||f.properties.TYPE_DESC===category).map(f=>({feature:f,distance:distanceMetres(origin,[f.geometry.coordinates[1],f.geometry.coordinates[0]])})).filter(x=>x.distance<=radius).sort((a,b)=>a.distance-b.distance);
}
export function formatDistance(m){return m<1000?`${Math.round(m)} m`:`${(m/1000).toFixed(1)} km`;}
