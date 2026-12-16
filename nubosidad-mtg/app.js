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
let cvBounds=null,opacity=.85,manualRefreshKey=0,viewRefreshTimer=null;
let selectedObservationTime=null,selectedLightningTime=null;
const renderState={
 cloud:{layer:null,pending:null,token:0,name:null},
 lightning:{layer:null,pending:null,token:0,name:null}
};
const status=message=>{$('status').textContent=message;};

// Solicitar una sola imagen WMS por extensión visible, no 20-40 teselas
// independientes. Conservamos la imagen anterior mientras carga la nueva.
function bufferedView(){
 const size=map.getSize();
 const dx=Math.round(size.x*.30),dy=Math.round(size.y*.30);
 const sw=map.containerPointToLatLng([-dx,size.y+dy]);
 const ne=map.containerPointToLatLng([size.x+dx,-dy]);
 return {
  bounds:L.latLngBounds(sw,ne),
  width:Math.max(256,Math.min(1600,Math.round(size.x*1.6))),
  height:Math.max(256,Math.min(1600,Math.round(size.y*1.6)))
 };
}
function getMapURL(name,view,crs,observationTime=null){
 const b=view.bounds;
 let coords;
 if(crs==='EPSG:3857'){
  const sw=L.CRS.EPSG3857.project(b.getSouthWest());
  const ne=L.CRS.EPSG3857.project(b.getNorthEast());
  coords=[sw.x,sw.y,ne.x,ne.y];
 }else{
  // WMS 1.3.0 EPSG:4326: latitud, longitud (orden de ejes).
  coords=[b.getSouth(),b.getWest(),b.getNorth(),b.getEast()];
 }
 const q=new URLSearchParams({
  SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetMap',
  LAYERS:name,STYLES:'',FORMAT:'image/png',TRANSPARENT:'TRUE',
  CRS:crs,BBOX:coords.join(','),
  WIDTH:String(view.width),HEIGHT:String(view.height)
 });
 if(observationTime)q.set('TIME',observationTime);
 // Solo el botón de actualización fuerza una nueva consulta sin caché.
 if(manualRefreshKey)q.set('_refresh',String(manualRefreshKey));
 return WMS+'?'+q.toString();
}
function clearRendering(which,removeCurrent=true){
 const s=renderState[which];
 s.token++;
 if(s.pending){map.removeLayer(s.pending);s.pending=null;}
 if(removeCurrent&&s.layer){map.removeLayer(s.layer);s.layer=null;}
 if(removeCurrent)s.name=null;
}
function requestWMS(which,name,pane,alpha,observationTime=null){
 const s=renderState[which];
 const token=++s.token;
 if(s.pending){map.removeLayer(s.pending);s.pending=null;}
 if(s.name!==name&&s.layer){map.removeLayer(s.layer);s.layer=null;}
 s.name=name;
 const view=bufferedView();
 function attempt(crs){
  const source=getMapURL(name,view,crs,observationTime);
  const layer=L.imageOverlay(source,view.bounds,{
   pane,opacity:alpha,interactive:false,
   alt:'Imagen meteorológica '+name,
   attribution:'Datos e imágenes © EUMETSAT · EUMETView'+
    (name==='mtg_fd:rgb_geocolour'?' · NASA Black Marble':'')
  });
  s.pending=layer;
  layer.on('load',()=>{
   if(token!==s.token){map.removeLayer(layer);return;}
   if(s.layer&&s.layer!==layer)map.removeLayer(s.layer);
   s.layer=layer;s.pending=null;
   if(which==='cloud'){
    if(observationTime)window.MetVlcObservation?.loaded(observationTime);
    else window.MetVlcObservation?.unverified();
    status(observationTime?'Imagen fechada cargada.':'Capa cargada.');
   }else if(which==='lightning'&&observationTime){
    window.MetVlcObservation?.loadedLightning(observationTime);
   }
  });
  layer.on('error',()=>{
   if(token!==s.token)return;
   map.removeLayer(layer);
   if(s.pending===layer)s.pending=null;
   if(crs==='EPSG:3857'){
    // Compatibilidad si el servicio rechaza reproyección a Mercator.
    attempt('EPSG:4326');
   }else if(which==='cloud'){
    window.MetVlcObservation?.unverified();
    status('EUMETView no devolvió la imagen fechada. Comprueba el servicio y la fecha disponible.');
   }else{
    window.MetVlcObservation?.failedLightning();
    console.warn('EUMETView no entregó la capa LI.');
   }
  });
  layer.addTo(map);
 }
 attempt('EPSG:3857');
}
function redrawCloud(){
 const id=$('product').value;
 const p=PRODUCTS[id];
 if(!p){clearRendering('cloud');status('Producto no disponible.');return;}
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
  SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetLegendGraphic',
  FORMAT:'image/png',LAYER:p.layer
 });
 img.src=WMS+'?'+q.toString();
 if(!$('show-product').checked){
  selectedObservationTime=null;
  window.MetVlcObservation?.hidden();
  clearRendering('cloud');status('Capa meteorológica oculta.');return;
 }
 selectedObservationTime=null;
 window.MetVlcObservation?.verifyPending();
 clearRendering('cloud');
 status('Comprobando la última fecha publicada…');
 window.MetVlcObservation?.refreshLayer();
}
function redrawLightning(){
 const checked=$('show-lightning').checked;
 $('li-note').hidden=!checked;
 $('li-time').hidden=!checked;
 selectedLightningTime=null;
 clearRendering('lightning');
 if(!checked){
  window.MetVlcObservation?.hideLightning();
  return;
 }
 $('li-time').textContent='Rayos LI: comprobando fecha…';
 window.MetVlcObservation?.refreshLightning();
}
function refresh(){
 manualRefreshKey=Date.now();
 window.MetVlcObservation?.reset();
 redrawCloud();
 redrawLightning();
}
function refreshOnMove(){
 if(viewRefreshTimer!==null)clearTimeout(viewRefreshTimer);
 viewRefreshTimer=setTimeout(()=>{
  viewRefreshTimer=null;
  const id=$('product').value;
  if($('show-product').checked&&PRODUCTS[id]){
   if(selectedObservationTime)
    requestWMS('cloud',PRODUCTS[id].layer,'mtg-cloud',opacity,selectedObservationTime);
  }
  if($('show-lightning').checked){
   if(selectedLightningTime)
    requestWMS('lightning','mtg_fd:li_afa','mtg-lightning',Math.min(1,opacity+.10),selectedLightningTime);
  }
 },280);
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
 for(const key of ['cloud','lightning']){
  const s=renderState[key];
  const value=key==='cloud'?opacity:Math.min(1,opacity+.10);
  if(s.layer)s.layer.setOpacity(value);
  if(s.pending)s.pending.setOpacity(value);
 }
});
$('refresh').addEventListener('click',refresh);
$('recenter').addEventListener('click',fitCV);
map.on('click',e=>{
 $('coords').textContent=e.latlng.lat.toFixed(5)+'° N · '+e.latlng.lng.toFixed(5)+'° E';
});
map.on('moveend',refreshOnMove);
loadContour();
redrawCloud();