'use strict';
const $=id=>document.getElementById(id);
const HOST='https://meteoincendiosvalencia-dot.github.io/visor-vegetacion/';
const REL='https://meteoincendiosvalencia-dot.github.io/visor-hotspots-viirs-incendios/';
const map=L.map('map',{center:[39.35,-0.45],zoom:8,preferCanvas:true});
L.control.scale({imperial:false}).addTo(map);
const bases={
 osm:L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}),
 imagery:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'© Esri'}),
 relief:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',{maxZoom:17,attribution:'© Esri'})
};let base=bases.osm.addTo(map);
map.createPane('combustible');map.getPane('combustible').style.zIndex=410;map.getPane('combustible').style.pointerEvents='none';
map.createPane('pendiente');map.getPane('pendiente').style.zIndex=420;map.getPane('pendiente').style.pointerEvents='none';
map.createPane('ndmi');map.getPane('ndmi').style.zIndex=430;map.getPane('ndmi').style.pointerEvents='none';
map.createPane('cv-outline');map.getPane('cv-outline').style.zIndex=610;map.getPane('cv-outline').style.pointerEvents='none';
map.createPane('descargas');map.getPane('descargas').style.zIndex=650;
const dots=L.layerGroup().addTo(map);
const ageBands=[{max:6,label:'0–6 horas',color:'#dc2a36'},{max:24,label:'6–24 horas',color:'#ef922d'},{max:48,label:'24–48 horas',color:'#d7bd38'},{max:72,label:'48–72 horas',color:'#7a889b'},{max:Infinity,label:'Más de 72 h o sin fecha',color:'#9691a0'}];
let fuelBase=HOST+'assets/scott/cv25/';
let points=[],published=[],capture=null,fuel=null,slope=null,ndmiOverlay=null,ndmiRequestId=0;
let fuelLayers=new Map(),slopeLayers=new Map(),alpha=.8;
const status=s=>$('status').textContent=s;
const fmt=date=>new Date(date).toLocaleString('es-ES',{timeZone:'Europe/Madrid',dateStyle:'short',timeStyle:'short'});
const iso=p=>p?.properties?.fecha_utc||null;
const age=p=>{let t=Date.parse(iso(p)||'');return Number.isFinite(t)?(Date.now()-t)/3600000:Infinity;};
function band(p){let a=age(p);return ageBands.find(b=>a<b.max)||ageBands[4];}
function xmlEsc(s){return String(s??'').replace(/[<>&"']/g,x=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[x]));}
function validatePoint(p){
 const c=p?.geometry?.coordinates;
 return p?.geometry?.type==='Point'&&Array.isArray(c)&&c.length>=2&&
  Number.isFinite(c[0])&&Number.isFinite(c[1])&&c[0]>-2.5&&c[0]<1.9&&c[1]>37.2&&c[1]<41.2;
}
function unique(list){
 const found=new Set();
 return list.filter(p=>{
  if(!validatePoint(p))return false;
  const c=p.geometry.coordinates;
  const key=[c[0].toFixed(5),c[1].toFixed(5),iso(p)||String(p.properties?.nombre||'')].join('|');
  if(found.has(key))return false;found.add(key);return true;
 });
}
function selected(){
 const period=$('period').value;
 let limit=period==='all'?Infinity:Number(period);
 return points.filter(p=>{
  if(limit===Infinity)return true;
  const h=age(p);return h>=0&&h<=limit;
 });
}
function popup(p){
 const pr=p.properties||{},c=p.geometry.coordinates;
 const wrap=document.createElement('div');
 const h=document.createElement('strong');h.textContent='Descarga eléctrica · SIGIF';wrap.append(h);
 for(const [k,v] of [['Fecha/hora',iso(p)?fmt(iso(p)):'no identificada'],
 ['Antigüedad',Number.isFinite(age(p))?age(p).toFixed(1)+' h':'sin fecha'],
 ['Coordenadas',c[1].toFixed(5)+', '+c[0].toFixed(5)],
 ['Descripción',pr.descripcion||pr.nombre||'Sin datos adicionales']]){
  const el=document.createElement('p');el.style.margin='5px 0';
  const strong=document.createElement('b');strong.textContent=k+': ';
  el.append(strong,document.createTextNode(String(v)));wrap.append(el);
 }
 return wrap;
}
function redraw(){
 dots.clearLayers();
 const data=selected();
 if($('show-rays').checked)for(const p of data){
  let c=p.geometry.coordinates;
  let m=L.circleMarker([c[1],c[0]],{radius:7,pane:'descargas',color:'#253844',weight:1.2,
   fillColor:band(p).color,fillOpacity:.94,bubblingMouseEvents:false});
  m.bindPopup(popup(p));dots.addLayer(m);
 }
 const oldest=points.map(p=>age(p)).filter(Number.isFinite);
 const hasNoDate=points.some(p=>!iso(p));
 status(data.length+' rayos en el periodo elegido · '+points.length+' registros cargados.'+
  (hasNoDate?' Hay registros sin fecha: solo se muestran en «Todos los registros».':'')+
  (capture?' Última captura publicada: '+capture+'.':''));
}
function updateLegend(){
 $('legend').replaceChildren();
 for(const b of ageBands){
  const row=document.createElement('div');row.className='legend-row';
  const sw=document.createElement('span');sw.className='swatch';sw.style.background=b.color;
  const txt=document.createElement('span');txt.textContent=b.label;row.append(sw,txt);$('legend').append(row);
 }
}
function tileBounds(m,t){
 const [x0,y0]=m.origin_upper_left_m,s=m.pixel_size_m*m.tile_size_px;
 const sw=L.CRS.EPSG3857.unproject(L.point(x0+t.col*s,y0-(t.row+1)*s));
 const ne=L.CRS.EPSG3857.unproject(L.point(x0+(t.col+1)*s,y0-t.row*s));
 return L.latLngBounds(sw,ne);
}
function displayTiles(m,tiles,enabled,baseUrl,pane){
 if(!enabled||!m){for(let x of tiles.values())map.removeLayer(x);tiles.clear();return;}
 let wanted=new Set(),bounds=map.getBounds().pad(.1);
 for(const t of m.tiles){
  const b=tileBounds(m,t);if(!bounds.intersects(b))continue;
  wanted.add(t.file);
  if(!tiles.has(t.file)){
   const layer=L.imageOverlay(baseUrl+t.file,b,{opacity:alpha,interactive:false,pane}).addTo(map);
   tiles.set(t.file,layer);
  }
 }
 for(const [key,layer] of tiles)if(!wanted.has(key)){map.removeLayer(layer);tiles.delete(key);}
}
function renderOverlays(){
 displayTiles(fuel,fuelLayers,$('show-fuel').checked,fuelBase+'color/','combustible');
 displayTiles(slope,slopeLayers,$('show-slope').checked,REL+'datos/pendiente/','pendiente');
}
async function getJSON(url){
 const r=await fetch(url+(url.includes('?')?'&':'?')+'v='+Date.now(),{cache:'no-store'});
 if(!r.ok)throw Error('HTTP '+r.status);
 return r.json();
}
function rows(items,target){
 target.replaceChildren();
 for(const v of items||[]){
  if(v.color==='transparent')continue;
  const row=document.createElement('div');row.className='legend-row';
  const sw=document.createElement('span');sw.className='swatch';sw.style.background=v.color;
  const txt=document.createElement('span');
  txt.textContent=(v.model?v.model+' · ':'')+v.label;row.append(sw,txt);target.append(row);
 }
}
async function toggleFuel(){
 if(!$('show-fuel').checked){renderOverlays();return;}
 try{
  if(!fuel){try{fuel=await getJSON(fuelBase+'manifest.json');}catch(e){fuelBase=HOST+'assets/scott/';fuel=await getJSON(fuelBase+'manifest.json');}}
  if(!Array.isArray(fuel.tiles))throw Error('No hay mosaicos');
  rows(fuel.legend,$('fuel-legend-rows'));renderOverlays();
 }catch(e){$('show-fuel').checked=false;status('No se pudo cargar combustible: '+e.message);}
}
async function toggleSlope(){
 if(!$('show-slope').checked){renderOverlays();return;}
 try{
  slope=slope||await getJSON(REL+'datos/pendiente/manifest.json');
  if(!Array.isArray(slope.tiles))throw Error('No hay mosaicos');
  rows(slope.legend,$('slope-legend-rows'));renderOverlays();
 }catch(e){$('show-slope').checked=false;status('No se pudo cargar pendiente: '+e.message);}
}
// NDMI compartido con el visor de vegetación. No se generan archivos duplicados.
async function toggleNDMI(){
 const seq=++ndmiRequestId;
 if(ndmiOverlay){map.removeLayer(ndmiOverlay);ndmiOverlay=null;}
 $('ndmi-legend').hidden=true;
 if(!$('show-ndmi').checked)return;
 try{
  const path=HOST+'assets/indices/ndmi/';
  const m=await getJSON(path+'manifest.json');
  if(seq!==ndmiRequestId||!$('show-ndmi').checked)return;
  if(m?.id!=='ndmi'||m.status!=='published'||
     !Array.isArray(m.bounds_wgs84)||m.bounds_wgs84.length!==4||
     !m.bounds_wgs84.every(Number.isFinite)||
     !Array.isArray(m.legend)||!m.legend.length||
     !/^[a-z0-9._-]+\.png$/i.test(m.image||''))
   throw Error('Datos NDMI no disponibles');
  const [west,south,east,north]=m.bounds_wgs84;
  if(west>=east||south>=north)throw Error('Extensión NDMI incorrecta');
  const imageURL=path+m.image+'?v='+encodeURIComponent(m.generated_utc||m.data_date||'1');
  const overlay=L.imageOverlay(imageURL,[[south,west],[north,east]],{
   pane:'ndmi',opacity:alpha,interactive:false,alt:m.label||'NDMI Sentinel-2'
  });
  overlay.on('error',()=>{
   if(seq!==ndmiRequestId)return;
   $('show-ndmi').checked=false;
   $('ndmi-legend').hidden=true;
   if(map.hasLayer(overlay))map.removeLayer(overlay);
   if(ndmiOverlay===overlay)ndmiOverlay=null;
   status('No se pudo cargar la imagen NDMI.');
  });
  if(seq!==ndmiRequestId||!$('show-ndmi').checked)return;
  ndmiOverlay=overlay.addTo(map);
  rows(m.legend,$('ndmi-legend-rows'));
  $('ndmi-date').textContent='Sentinel-2 · Datos: '+(m.data_date||'fecha no disponible')+' · '+(m.clip_scope||'Provincia de Valencia');
  $('ndmi-legend').hidden=false;
 }catch(e){
  if(seq!==ndmiRequestId)return;
  $('show-ndmi').checked=false;
  $('ndmi-legend').hidden=true;
  status('No se pudo cargar NDMI: '+e.message);
 }
}
async function loadPublished(){
 try{
  const [m,d]=await Promise.all([
   getJSON('datos/manifest_rayos.json'),
   getJSON('datos/rayos_historico.geojson')
  ]);
  if(d?.type!=='FeatureCollection'||!Array.isArray(d.features))throw Error('GeoJSON incorrecto');
  published=unique(d.features);points=published.slice();capture=m.captured_at||null;
  $('source-date').textContent=capture?'Captura: '+fmt(capture):'Sin captura publicada';
  if(m.status!=='published'){
   points=[];
   dots.clearLayers();
   status('Sin impactos publicados.');
  }else {redraw();document.dispatchEvent(new CustomEvent('metvlc:publication',{detail:{type:'rayos',capturedAt:capture}}));}
 }catch(e){points=[];capture=null;redraw();status('No se pudieron cargar los datos SIGIF.');}
}
function normalizeDate(s){
 if(!s)return null;
 const x=String(s).trim();
 const timestamp=Date.parse(x);
 if(Number.isFinite(timestamp))return new Date(timestamp).toISOString();
 // Fecha en descripciones: dd/mm/yyyy hh:mm, interpretada en Europa/Madrid.
 const m=/(\d{1,2})\/(\d{1,2})\/(\d{4})[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(x);
 if(!m)return null;
 const yy=Number(m[3]),mm=Number(m[2]),dd=Number(m[1]),hh=Number(m[4]),mi=Number(m[5]),ss=Number(m[6]||0);
 if(mm<1||mm>12||dd<1||dd>31||hh>23||mi>59||ss>59)return null;
 // Sin zona horaria en origen: no atribuir un instante UTC impreciso.
 return null;
}
function parseKML(text){
 const dom=new DOMParser().parseFromString(text,'application/xml');
 if(dom.querySelector('parsererror'))throw Error('El XML KML es inválido');
 // SIGIF entrega un <Document> KML como raíz, incluso con cero Placemarks.
 if(!['kml','Document','Folder'].includes(dom.documentElement?.localName)||
    dom.documentElement?.namespaceURI!=='http://www.opengis.net/kml/2.2')
   throw Error('El archivo no contiene un documento KML válido de SIGIF');
 const local=(el,name)=>Array.from(el.getElementsByTagName('*')).find(x=>x.localName===name);
 const placemarks=Array.from(dom.getElementsByTagName('*')).filter(x=>x.localName==='Placemark');
 const features=[];
 for(const mark of placemarks){
  const pt=local(mark,'Point'),loc=pt&&local(pt,'coordinates');
  if(!loc)continue;
  let c=loc.textContent.trim().split(',').map(Number);
  if(!Number.isFinite(c[0])||!Number.isFinite(c[1]))continue;
  const name=local(mark,'name')?.textContent?.trim()||'';
  const desc=local(mark,'description')?.textContent?.trim()||'';
  const t=local(mark,'when')?.textContent||local(mark,'begin')?.textContent||'';
  const date=normalizeDate(t)||normalizeDate(desc)||normalizeDate(name);
  features.push({type:'Feature',geometry:{type:'Point',coordinates:[c[0],c[1]]},
   properties:{fecha_utc:date,nombre:name,descripcion:desc.slice(0,300)}});
 }
 return features;
}
function parseGeo(text){
 const j=JSON.parse(text),list=j.type==='FeatureCollection'?j.features: j.type==='Feature'?[j]:[];
 return list.map(f=>({...f,properties:{
  ...f.properties,fecha_utc:normalizeDate(f.properties?.fecha_utc||f.properties?.timestamp||f.properties?.fecha)||null
 }}));
}
async function importFiles(files){
 if(!files.length)return;
 let added=[];
 for(const f of files){
  const name=f.name.toLowerCase();
  if(f.size>15_000_000)throw Error('Archivo demasiado grande (máximo 15 MB): '+f.name);
  if(name.endsWith('.kmz')){
   if(typeof JSZip==='undefined')throw Error('No se pudo cargar el lector KMZ. Revisa la conexión.');
   const zip=await JSZip.loadAsync(await f.arrayBuffer());
   const kmllist=Object.values(zip.files).filter(x=>!x.dir&&x.name.toLowerCase().endsWith('.kml'));
   if(!kmllist.length)throw Error('El KMZ no contiene ningún KML');
   for(const kml of kmllist)added.push(...parseKML(await kml.async('text')));
  }else if(name.endsWith('.kml'))added.push(...parseKML(await f.text()));
  else if(name.endsWith('.geojson')||name.endsWith('.json'))added.push(...parseGeo(await f.text()));
  else throw Error('Extensión no admitida: '+f.name);
 }
 const before=points.length;
 points=unique(points.concat(added));
 redraw();
 status(added.length===0
  ?'KMZ/KML válido · 0 impactos. Datos de la red no verificados.'
  :'Importación local: '+(points.length-before)+' impactos nuevos (solo este navegador).');
}
function download(name,content,type){
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));
 link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function exportKML(){
 const data=selected();
 let content='<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>MetVlc Rayos</name>';
 for(const f of data){
  let p=f.properties||{},xy=f.geometry.coordinates;
  content+='<Placemark><name>'+xmlEsc(p.nombre||'Descarga')+'</name>'+
   (iso(f)?'<TimeStamp><when>'+xmlEsc(iso(f))+'</when></TimeStamp>':'')+
   '<description>'+xmlEsc(p.descripcion||'Fuente: SIGIF')+'</description>'+
   '<Point><coordinates>'+xy[0]+','+xy[1]+',0</coordinates></Point></Placemark>';
 }
 content+='</Document></kml>';
 download('metvlc_rayos_'+$('period').value+'.kml',content,'application/vnd.google-earth.kml+xml');
}
function downloadGeo(){
 download('rayos_historico.geojson',JSON.stringify({type:'FeatureCollection',features:points},null,2),'application/geo+json');
}
$('period').addEventListener('change',redraw);
$('show-rays').addEventListener('change',redraw);
$('show-fuel').addEventListener('change',toggleFuel);
$('show-slope').addEventListener('change',toggleSlope);
$('show-ndmi').addEventListener('change',toggleNDMI);
$('basemap').addEventListener('change',e=>{
 map.removeLayer(base);base=bases[e.target.value].addTo(map);
});
$('opacity').addEventListener('input',e=>{
 alpha=Number(e.target.value)/100;$('opacity-value').textContent=e.target.value+' %';
 for(const m of [fuelLayers,slopeLayers])for(const x of m.values())x.setOpacity(alpha);
 if(ndmiOverlay)ndmiOverlay.setOpacity(alpha);
});
$('reload').addEventListener('click',loadPublished);
$('export').addEventListener('click',exportKML);
$('geojson').addEventListener('click',downloadGeo);
$('upload').addEventListener('click',()=>$('file').click());
$('file').addEventListener('change',e=>importFiles([...e.target.files]).catch(x=>status('Error de importación: '+x.message)).finally(()=>e.target.value=''));
$('fullscreen').addEventListener('click',()=>{
 if(!document.fullscreenElement)document.documentElement.requestFullscreen?.();
 else document.exitFullscreen?.();
});
map.on('moveend zoomend',renderOverlays);
async function loadCVOutline(){
 try{
  const geo=await getJSON(REL+'datos/comunitat_valenciana.geojson');
  if(geo?.type!=='FeatureCollection'||!Array.isArray(geo.features)||!geo.features.length)throw Error('Límite autonómico inválido');
  L.geoJSON(geo,{pane:'cv-outline',interactive:false,style:{color:'#ffffff',weight:5,opacity:.9,fill:false}}).addTo(map);
  const border=L.geoJSON(geo,{pane:'cv-outline',interactive:false,style:{color:'#14557e',weight:2.5,opacity:1,fill:false}}).addTo(map);
  const bounds=border.getBounds();
  if(bounds.isValid())map.fitBounds(bounds.pad(.03));
 }catch(e){console.warn('Límite Comunitat Valenciana:',e);}
}
updateLegend();loadPublished();loadCVOutline();