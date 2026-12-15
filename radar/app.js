'use strict';
/* MetVlc · radar AEMET. Solo lectura local: los TIFF no se transmiten al servidor.
   No se extrapolan datos meteorológicos ni se sustituyen fechas por la del sistema. */
const $=id=>document.getElementById(id);
const defs={
 ppi:{label:'Reflectividad PPI',unit:'dBZ',description:'Reflectividad del barrido inferior (elevación aproximada de 0,5°).'},
 echotop:{label:'Echo Top',unit:'Altitud sobre nivel del mar · km',description:'Altura del eco más alto que supera 12 dBZ; no equivale a la cima de la nube.'},
 acc1:{label:'Precipitación acumulada · 1 h',unit:'mm',description:'Precipitación estimada por radar durante la última hora.'},
 acc6:{label:'Precipitación acumulada · 6 h',unit:'mm',description:'Precipitación estimada por radar durante las últimas seis horas.'}
};
const map=L.map('map',{center:[39.35,-0.5],zoom:8,preferCanvas:true});
L.control.scale({imperial:false}).addTo(map);
const bases={
 osm:L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}),
 sat:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'© Esri'}),
 rel:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',{maxZoom:17,attribution:'© Esri'})
};
let base=bases.osm.addTo(map);
map.createPane('radar');map.getPane('radar').style.zIndex=450;map.getPane('radar').style.pointerEvents='none';
map.createPane('cv-outline');map.getPane('cv-outline').style.zIndex=610;map.getPane('cv-outline').style.pointerEvents='none';
let cvBounds=null;
const loaded=new Map();
let busy=false,opacity=0.75;
const status=message=>{$('status').textContent=message;};
function fitCV(){
 if(cvBounds?.isValid())map.fitBounds(cvBounds.pad(0.03),{maxZoom:9});
 else map.setView([39.35,-0.5],8);
}
async function loadOutline(){
 try{
  const response=await fetch('../datos/comunitat_valenciana.geojson',{cache:'force-cache'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const data=await response.json();
  if(data.type!=='FeatureCollection'||!data.features?.length)throw Error('GeoJSON incorrecto');
  L.geoJSON(data,{pane:'cv-outline',interactive:false,style:{color:'#ffffff',weight:5,opacity:.9,fill:false}}).addTo(map);
  const layer=L.geoJSON(data,{pane:'cv-outline',interactive:false,style:{color:'#14557e',weight:2.5,opacity:1,fill:false}}).addTo(map);
  cvBounds=layer.getBounds();fitCV();
 }catch(error){console.warn('Límite autonómico:',error);}
}
function showSelected(){
 const id=$('product').value;
 const p=defs[id];
 $('legend-name').textContent=p.label;
 $('legend-unit').textContent=p.unit;
 $('legend-description').textContent=p.description;
 for(const [key,item] of loaded){
  if(map.hasLayer(item.layer))map.removeLayer(item.layer);
  if(key===id&&$('visible').checked)item.layer.setOpacity(opacity).addTo(map);
 }
 const current=loaded.get(id);
 status(current?
  'Archivo cargado: '+current.name+'\nProducto elegido manualmente: '+p.label+'. Tipo y fecha sin verificar.':
  'Sin archivo para '+p.label+'. Descarga el GeoTIFF AEMET y pulsa «Cargar GeoTIFF».');
}
function rgbaToCanvas(image,rgba){
 const width=image.getWidth(),height=image.getHeight();
 const count=width*height;
 const channels=rgba.length/count;
 if(![3,4].includes(channels))throw Error('El GeoTIFF no contiene una imagen RGB/RGBA compatible');
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d',{willReadFrequently:false});
 const data=ctx.createImageData(width,height);
 for(let i=0;i<count;i++){
  const src=i*channels,dst=i*4;
  data.data[dst]=rgba[src];data.data[dst+1]=rgba[src+1];
  data.data[dst+2]=rgba[src+2];
  data.data[dst+3]=channels===4?rgba[src+3]:255;
 }
 ctx.putImageData(data,0,0);
 return canvas;
}
async function blobPNG(canvas){
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
 if(!blob)throw Error('El navegador no pudo crear la capa PNG');
 return URL.createObjectURL(blob);
}
async function importGeoTIFF(file){
 if(busy||!file)return;
 if(file.size>35_000_000)throw Error('GeoTIFF demasiado grande (máximo 35 MB)');
 if(!/\.(tif|tiff|geotiff)$/i.test(file.name))throw Error('Selecciona un archivo GeoTIFF');
 if(typeof GeoTIFF==='undefined')throw Error('No se pudo cargar el lector GeoTIFF');
 busy=true;$('load').disabled=true;status('Leyendo GeoTIFF…');
 let url=null;
 try{
  const tiff=await GeoTIFF.fromArrayBuffer(await file.arrayBuffer());
  const image=await tiff.getImage();
  const keys=image.getGeoKeys();
  if(Number(keys.GeographicTypeGeoKey)!==4326)
   throw Error('Se admite EPSG:4326 (WGS84). Reproyecta el GeoTIFF antes de cargarlo.');
  const width=image.getWidth(),height=image.getHeight();
  if(width<=0||height<=0||width>4096||height>4096||width*height>8_000_000)
   throw Error('Dimensiones del TIFF demasiado grandes');
  const bounds=image.getBoundingBox();
  if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite))
   throw Error('GeoTIFF sin georreferenciación válida');
  const [west,south,east,north]=bounds;
  if(west>=east||south>=north||west< -180||east>180||south< -90||north>90)
   throw Error('Coordenadas del GeoTIFF fuera de rango');
  const rgb=await image.readRGB({interleave:true,enableAlpha:true});
  url=await blobPNG(rgbaToCanvas(image,rgb));
  const id=$('product').value;
  const layer=L.imageOverlay(url,[[south,west],[north,east]],{pane:'radar',opacity,interactive:false});
  const old=loaded.get(id);
  if(old){if(map.hasLayer(old.layer))map.removeLayer(old.layer);URL.revokeObjectURL(old.url);}
  loaded.set(id,{url,layer,name:file.name});
  url=null;
  showSelected();
 }finally{
  if(url)URL.revokeObjectURL(url);
  busy=false;$('load').disabled=false;
 }
}
$('product').addEventListener('change',showSelected);
$('visible').addEventListener('change',showSelected);
$('basemap').addEventListener('change',e=>{
 map.removeLayer(base);base=bases[e.target.value].addTo(map);base.bringToBack();
});
$('opacity').addEventListener('input',e=>{
 opacity=Number(e.target.value)/100;
 $('opacity-value').textContent=e.target.value+' %';
 for(const item of loaded.values())item.layer.setOpacity(opacity);
});
$('load').addEventListener('click',()=>$('file').click());
$('file').addEventListener('change',e=>{
 const file=e.target.files?.[0];
 importGeoTIFF(file).catch(err=>status('No se pudo cargar: '+err.message)).finally(()=>e.target.value='');
});
$('fit').addEventListener('click',fitCV);
loadOutline();showSelected();