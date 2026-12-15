import {mkdir,copyFile,writeFile,readFile} from 'node:fs/promises';
import {downloadData,cleanFeatures} from '../data.js';
const root=new URL('../',import.meta.url), dest=new URL('../dist/',import.meta.url);
await mkdir(new URL('data/',dest),{recursive:true});
for(const f of ['index.html','style.css','app.js','data.js','icon.svg'])await copyFile(new URL(f,root),new URL(f,dest));
try{const d=await downloadData();await writeFile(new URL('data/cameras.geojson',dest),JSON.stringify(d));console.log(`Downloaded ${d.features.length} records.`);}catch(e){console.warn(`Live download failed: ${e.message}`);try{const d=JSON.parse(await readFile(new URL('data/cameras.geojson',root),'utf8'));if(!cleanFeatures(d.features).length)throw Error('empty snapshot');await copyFile(new URL('data/cameras.geojson',root),new URL('data/cameras.geojson',dest));console.log('Using repository snapshot.');}catch{console.warn('No repository snapshot available; browser will try the council API.');}}
