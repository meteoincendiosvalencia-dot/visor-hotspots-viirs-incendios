'use strict';
// Visualización directa de imágenes WMS de EUMETView.
// No descarga NetCDF, no simula datos y no ejecuta GitHub Actions.
const $=id=>document.getElementById(id);
const WMS='https://view.eumetsat.int/geoserver/wms';
const PRODUCTS={
 cloudtype:{
  layer:'mtg_fd:rgb_cloudtype',
  label:'Tipo de nube · MTG RGB',
  desc:'Composición Cloud Type RGB: combina altura, espesor óptico y fase nubosa.',
  qualification:'Es una imagen interpretativa, no los valores categóricos del NetCDF CT 0680.',
  link:'https://view.eumetsat.int/productviewer/productDetails/mtg_fd%3Argb_cloudtype'
 },
 cloudphase:{
  layer:'mtg_fd:rgb_cloudphase',
  label:'Fase nubosa · MTG RGB',
  desc:'Composición de fase nubosa que ayuda a distinguir hielo y agua en la cima de las nubes.',
  qualification:'RGB cualitativo: los colores no representan un valor físico directo.',
  link:'https://view.eumetsat.int/productviewer/productDetails/mtg_fd%3Argb_cloudphase'
 },
 geocolour:{
  layer:'mtg_fd:rgb_geocolour',
  label:'GeoColour · MTG',
  desc:'Representación visual de la nubosidad y la superficie.',
  qualification:'Composición visual, no un producto cuantitativo de altura o temperatura. Incluye el componente NASA Black Marble.',
  link:'https://view.eumetsat.int/productviewer/productDetails/mtg_fd%3Argb_geocolour'
 },
 'cth-msg':{
  layer:'msg_fes:cth',
  label:'Altura de la cima · MSG',
  desc:'Altura estimada de la cima de las nubes en el producto MSG Cloud Top Height.',
  qualification:'ATENCIÓN: producto MSG, no MTG. No sustituye a CTTH MTG 0681. Consulte la escala oficial.',
  link:'https://view.eumetsat.int/productviewer/productDetails/msg_fes%3Acth'
 }
};
const map=L.map('map',{center:[39.4,-0.5],zoom:8,preferCanvas:true});
L.control.scale({imperial:false}).addTo(map);
const bases={
 osm:L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}),
 sat:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'© Esri'}),
 rel:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',{maxZoom:17,attribution:'© Esri'})
};
let activeBase=bases.osm.addTo(map);
map.createPane('mtg-cloud');map.getPane('mtg-cloud').style.zIndex=430;
map.getPane('mtg-cloud').style.pointerEvents='none';
map.createPane('mtg-lightning');map.getPane('mtg-lightning').style.zIndex=540;
map.getPane('mtg-lightning').style.pointerEvents='none';
map.createPane('cv-outline');map.getPane('cv-outline').style.zIndex=610;
map.getPane('cv-outline').style.pointerEvents='none';
let cloudLayer=null,lightningLayer=null,cvBounds=null,opacity=.85,refreshSeq=0;
const status=message=>{$('status').textContent=message;};
function overlayWMS(name,pane,alpha,sourceStamp) {
 const service=WMS+'?cache='+encodeURIComponent(sourceStamp);
 return L.tileLayer.wms(service,{
  layers:name,
  styles:'',
  format:'image/png',
  transparent:true,
  version:'1.1.1',
  tiled:true,
  pane,
  opacity:alpha,
  maxZoom:19,
  attribution:'Datos e imágenes © EUMETSAT · EUMETView'+(name==='mtg_fd:rgb_geocolour'?' · NASA Black Marble':'')
 });
}
function layerStatus(layer,id,sequence){
 let errors=0,loads=0;
 layer.on('tileload',()=>{
  loads++;
  if(sequence!==refreshSeq||$('product').value!==id||!$('show-product').checked)return;
  if(loads===1)status('Imagen WMS recibida. Hora de adquisición no verificada; comprueba el producto oficial.');
 });
 layer.on('tileerror',()=>{
  errors++;
  if(sequence!==refreshSeq||$('product').value!==id||!$('show-product').checked)return;
  if(errors>=2&&loads===0)status('EUMETView no está entregando imágenes para esta capa. Prueba «Actualizar vista» o ábrela en EUMETView.');
 });
}
function redrawCloud(){
 refreshSeq++;
 const sequence=refreshSeq;
 const id=$('product').value;
 const p=PRODUCTS[id];
 if(!p){status('Producto no disponible.');return;}
 $('legend-title').textContent=p.label;
 $('legend-description').textContent=p.desc;
 $('legend-qualification').textContent=p.qualification;
 $('official-layer-link').href=p.link;
 const img=$('legend-img');
 img.hidden=true;
 img.onload=()=>{
  if(img.naturalWidth>=12&&img.naturalHeight>=12)img.hidden=false;
 };
 img.onerror=()=>{img.hidden=true;};
 const q=new URLSearchParams({
  SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetLegendGraphic',
  FORMAT:'image/png',LAYER:p.layer
 });
 img.src=WMS+'?'+q.toString();
 if(cloudLayer){map.removeLayer(cloudLayer);cloudLayer=null;}
 if(!$('show-product').checked){status('Capa meteorológica oculta.');return;}
 cloudLayer=overlayWMS(p.layer,'mtg-cloud',opacity,Date.now());
 layerStatus(cloudLayer,id,sequence);
 cloudLayer.addTo(map);
 status('Solicitando imágenes WMS a EUMETView…');
}
function redrawLightning(){
 $('li-note').hidden=!$('show-lightning').checked;
 if(lightningLayer){map.removeLayer(lightningLayer);lightningLayer=null;}
 if(!$('show-lightning').checked)return;
 lightningLayer=overlayWMS('mtg_fd:li_afa','mtg-lightning',Math.min(1,opacity+.10),Date.now());
 let failed=false;
 lightningLayer.on('tileerror',()=>{
  if(failed)return;failed=true;
  console.warn('EUMETView no entregó la capa LI AFA.');
 });
 lightningLayer.addTo(map);
}
function refresh(){
 redrawCloud();
 redrawLightning();
}
function fitCV(){
 if(cvBounds?.isValid())map.fitBounds(cvBounds.pad(.04),{maxZoom:9});
 else map.setView([39.35,-0.5],8);
}
async function loadContour(){
 try{
  const r=await fetch('../datos/comunitat_valenciana.geojson',{cache:'force-cache'});
  if(!r.ok)throw Error('HTTP '+r.status);
  const geo=await r.json();
  if(geo?.type!=='FeatureCollection'||!Array.isArray(geo.features)||!geo.features.length)
   throw Error('GeoJSON incorrecto');
  L.geoJSON(geo,{
   pane:'cv-outline',interactive:false,style:{color:'#ffffff',weight:5,opacity:.9,fill:false}
  }).addTo(map);
  const border=L.geoJSON(geo,{
   pane:'cv-outline',interactive:false,style:{color:'#14557e',weight:2.5,opacity:1,fill:false}
  }).addTo(map);
  cvBounds=border.getBounds();fitCV();
 }catch(e){console.warn('Límite Comunitat Valenciana:',e);}
}
$('product').addEventListener('change',redrawCloud);
$('show-product').addEventListener('change',redrawCloud);
$('show-lightning').addEventListener('change',redrawLightning);
$('basemap').addEventListener('change',e=>{
 if(activeBase)map.removeLayer(activeBase);
 activeBase=bases[e.target.value];activeBase.addTo(map);activeBase.bringToBack();
});
$('opacity').addEventListener('input',e=>{
 opacity=Number(e.target.value)/100;
 $('opacity-value').textContent=e.target.value+' %';
 if(cloudLayer)cloudLayer.setOpacity(opacity);
 if(lightningLayer)lightningLayer.setOpacity(Math.min(1,opacity+.10));
});
$('refresh').addEventListener('click',refresh);
$('recenter').addEventListener('click',fitCV);
map.on('click',e=>{
 $('coords').textContent=e.latlng.lat.toFixed(5)+'° N · '+e.latlng.lng.toFixed(5)+'° E';
});
loadContour();
redrawCloud();