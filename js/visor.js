'use strict';
const $=id=>document.getElementById(id);
const FUEL_TILES='https://meteoincendiosvalencia-dot.github.io/visor-vegetacion/assets/scott/color/';
const map=L.map('map',{center:[39.35,-0.5],zoom:8,preferCanvas:true});
const baseMaps={
 osm:L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}),
 imagery:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'© Esri'}),
 terrain:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',{maxZoom:17,attribution:'© Esri'})
};
let activeBase=baseMaps.osm.addTo(map);
L.control.scale({imperial:false}).addTo(map);
map.createPane('combustible');map.getPane('combustible').style.zIndex=410;map.getPane('combustible').style.pointerEvents='none';
map.createPane('pendiente');map.getPane('pendiente').style.zIndex=420;map.getPane('pendiente').style.pointerEvents='none';
map.createPane('rayos');map.getPane('rayos').style.zIndex=650;
const dots=L.layerGroup().addTo(map);
const ageLegend=[['0–6 horas','#e7282a'],['6–24 horas','#f58b20'],['24–48 horas','#e8c43c'],['48–72 horas','#698ba4'],['72 horas–7 días','#80748c']];
let points=[],manifest=null,fuel=null,fuelImages=new Map(),slopeManifest=null,slopeImages=new Map();
let alpha=0.75,selected=[],rectangle=null,selectMode=false,firstCorner=null,fetchSeq=0;
function escapeHtml(t){return String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function status(t){$('status').textContent=t;}
async function getJSON(url){
 const r=await fetch(url+(url.includes('?')?'&':'?')+'v='+Date.now(),{cache:'no-store'});
 if(!r.ok)throw Error('HTTP '+r.status+' leyendo '+url);
 return await r.json();
}
function hoursAgo(f){
 const t=Date.parse(f.properties?.fecha_utc||'');
 return Number.isFinite(t)?(Date.now()-t)/3600000:Infinity;
}
function colorFor(f){const h=hoursAgo(f);return h<=6?ageLegend[0][1]:h<=24?ageLegend[1][1]:h<=48?ageLegend[2][1]:h<=72?ageLegend[3][1]:ageLegend[4][1];}
function popupFor(f){
 const p=f.properties||{},xy=f.geometry.coordinates;
 const dt=Date.parse(p.fecha_utc||'');
 const when=Number.isFinite(dt)?new Date(dt).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}):'Sin fecha';
 const confidence={h:'Alta',n:'Nominal',l:'Baja'}[String(p.confianza||'').toLowerCase()]||p.confianza||'No disponible';
 const frp=Number.isFinite(p.frp_mw)?p.frp_mw.toFixed(1)+' MW':'No disponible';
 return '<strong>Anomalía térmica VIIRS · '+escapeHtml(p.satelite||'')+'</strong><hr>'+
  '<b>Fecha y hora:</b> '+escapeHtml(when)+'<br><b>Antigüedad:</b> '+hoursAgo(f).toFixed(1)+' h'+
  '<br><b>Confianza:</b> '+escapeHtml(confidence)+'<br><b>Potencia radiativa:</b> '+frp+
  '<br><b>Coordenadas:</b> '+xy[1].toFixed(5)+', '+xy[0].toFixed(5)+
  '<br><small>Detección satelital; no implica incendio confirmado.</small>';
}
function drawPoints(){
 dots.clearLayers();
 if(!$('show-hotspots').checked)return;
 for(const f of points){
  if(f.geometry?.type!=='Point')continue;
  const xy=f.geometry.coordinates;
  if(!Number.isFinite(xy[0])||!Number.isFinite(xy[1]))continue;
  const layer=L.circleMarker([xy[1],xy[0]],{pane:'rayos',radius:7,
    color:'#152d36',weight:1.5,fillColor:colorFor(f),fillOpacity:.93,bubblingMouseEvents:false});
  layer.bindPopup(popupFor(f));dots.addLayer(layer);
 }
}
function resetSelection(){
 selected=[];$('download-selected').disabled=true;
 if(rectangle){map.removeLayer(rectangle);rectangle=null;}
 firstCorner=null;selectMode=false;$('select-area').textContent='Seleccionar área';
 $('selection-info').textContent='Selecciona un área marcando dos esquinas sobre el mapa.';
}
async function loadHotspots(){
 const seq=++fetchSeq,period=$('period').value;status('Cargando puntos calientes '+period+'...');
 try{
  const result=await Promise.all([getJSON('datos/hotspots/manifest_hotspots.json'),getJSON('datos/hotspots/hotspots_'+period+'.geojson')]);
  if(seq!==fetchSeq)return;
  manifest=result[0];const data=result[1];
  if(manifest.status!=='published'){
   points=[];drawPoints();
   status('Pendiente de la primera actualización real con NASA FIRMS desde GitHub.');
   return;
  }
  if(data.type!=='FeatureCollection'||!Array.isArray(data.features))throw Error('GeoJSON no válido');
  points=data.features;drawPoints();
  const t=Date.parse(manifest.captured_at||''),when=Number.isFinite(t)?new Date(t).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}):'no disponible';
  const last=Date.parse(manifest.last_detection_utc||'');
  const latest=Number.isFinite(last)?new Date(last).toLocaleString('es-ES',{timeZone:'Europe/Madrid'}):'ninguna en los últimos 7 días';
  status(points.length+' detecciones · '+$('period').selectedOptions[0].text+' · consulta NASA: '+when+
    ' · última detección registrada: '+latest+'.'+
    (points.length===0?' No constan detecciones publicadas en este periodo; esto no descarta incendios.':''));
 }catch(e){if(seq===fetchSeq){points=[];drawPoints();status('No se pudieron leer las detecciones: '+e.message);}}
}
function fuelBounds(tile){
 const origin=fuel.origin_upper_left_m,s=fuel.pixel_size_m*fuel.tile_size_px;
 const west=origin[0]+tile.col*s,east=west+s,north=origin[1]-tile.row*s,south=north-s;
 const sw=L.CRS.EPSG3857.projection.unproject(L.point(west,south));
 const ne=L.CRS.EPSG3857.projection.unproject(L.point(east,north));
 return L.latLngBounds(sw,ne);
}
function displayFuel(){
 if(!fuel||!$('show-fuel').checked){for(const layer of fuelImages.values())map.removeLayer(layer);fuelImages.clear();return;}
 const visible=new Set();
 for(const t of fuel.tiles){
  const bounds=fuelBounds(t);
  if(!map.getBounds().intersects(bounds))continue;
  visible.add(t.file);
  if(!fuelImages.has(t.file)){
   const layer=L.imageOverlay(FUEL_TILES+t.file,bounds,{pane:'combustible',opacity:alpha,interactive:false}).addTo(map);
   fuelImages.set(t.file,layer);
  }
 }
 for(const [name,layer] of fuelImages){
  if(!visible.has(name)){map.removeLayer(layer);fuelImages.delete(name);}
 }
}
function drawLegend(){
 let markup='<div class="legend-title">Antigüedad de detección</div>';
 for(const item of ageLegend){markup+='<div class="legend-row"><i class="swatch" style="background:'+item[1]+'"></i><span>'+item[0]+'</span></div>';}
 if(fuel&&$('show-fuel').checked){
  markup+='<hr><div class="legend-title">Scott-Burgan · modelos de combustible</div>'+
    '<p class="note">Paleta de 2021 · misma cartografía del visor de vegetación (25 m).</p>';
  for(const item of fuel.legend){
   markup+='<div class="legend-row"><i class="swatch" style="background:'+escapeHtml(item.color)+'"></i>'+
     '<span>'+escapeHtml(item.model)+' · '+escapeHtml(item.label)+'</span></div>';
  }
 }
 if($('show-slope').checked){
  markup+='<hr><div class="legend-title">Pendiente ICV 2018</div><p class="note">Hasta el 25 %: transparente</p>';
  for(const [label,color] of [['>25 % a 30 %','#ffff00'],['>30 % a 50 %','#ff8500'],['>50 %','#910000']]){
   markup+='<div class="legend-row"><i class="swatch" style="background:'+color+'"></i><span>'+label+'</span></div>';
  }
 }
 $('legend-contents').innerHTML=markup;
}
async function toggleFuel(){
 if(!$('show-fuel').checked){displayFuel();drawLegend();return;}
 try{
  if(!fuel)fuel=await getJSON('datos/scott_manifest.json');
  if(!Array.isArray(fuel.tiles)||!Array.isArray(fuel.legend))throw Error('Manifiesto no válido');
  displayFuel();drawLegend();
 }catch(e){$('show-fuel').checked=false;drawLegend();status('Combustible no disponible: '+e.message);}
}
// Pendiente ICV 2018. El GeoTIFF EPSG:25830 fue reproyectado
// realmente a teselas EPSG:3857; solo se publica esta versión validada.
// No utilizar WMS/ArcGIS como respaldo: su georreferencia podría diferir.
function slopeBounds(tile){
 const m=slopeManifest;
 const side=m.pixel_size_m*m.tile_size_px;
 const west=m.origin_upper_left_m[0]+tile.col*side;
 const east=west+side;
 const north=m.origin_upper_left_m[1]-tile.row*side;
 const south=north-side;
 // Los metros EPSG:3857 se convierten a latitud/longitud antes de Leaflet.
 const sw=L.CRS.EPSG3857.projection.unproject(L.point(west,south));
 const ne=L.CRS.EPSG3857.projection.unproject(L.point(east,north));
 return L.latLngBounds(sw,ne);
}
async function prepareSlope(){
 $('show-slope').disabled=true;
 $('slope-note').textContent='(validando la georreferenciación)';
 try{
  const m=await getJSON('datos/pendiente/manifest.json');
  if(m.web_crs!=='EPSG:3857'||m.source_crs!=='EPSG:25830'||
     m.pixel_size_m!==25||m.tile_size_px!==1024||
     !Array.isArray(m.origin_upper_left_m)||m.origin_upper_left_m.length!==2||
     !Array.isArray(m.tiles)||m.tiles.length<90||
     !m.tiles.every(t=>Number.isInteger(t.row)&&Number.isInteger(t.col)&&
       /^r\d\d-c\d\d\.png$/.test(t.file)))
   throw Error('Manifiesto de pendiente no compatible');
  slopeManifest=m;
  // Control geográfico con las coordenadas del TIFF original del ICV.
  // El origen del mosaico debe estar al NO de la Comunitat Valenciana.
  const nw=L.CRS.EPSG3857.projection.unproject(L.point(
    m.origin_upper_left_m[0],m.origin_upper_left_m[1]));
  if(nw.lat<40||nw.lat>42||nw.lng< -3||nw.lng>0)
   throw Error('La georreferenciación no coincide con la Comunitat Valenciana');
  $('show-slope').disabled=false;
  $('slope-note').textContent='(100 mosaicos propios · 25 m)';
  displaySlope();
 }catch(e){
  slopeManifest=null;
  $('show-slope').checked=false;
  $('show-slope').disabled=true;
  clearSlope();
  $('slope-note').textContent='(cartografía no disponible)';
  console.warn('Pendiente ICV: no se muestra cartografía sin georreferencia validada.',e);
 }
}
function clearSlope(){
 for(const layer of slopeImages.values())map.removeLayer(layer);
 slopeImages.clear();
}
function displaySlope(){
 if(!$('show-slope').checked||!slopeManifest){clearSlope();return;}
 const visible=new Set();
 for(const tile of slopeManifest.tiles){
  const bounds=slopeBounds(tile);
  if(!bounds.isValid()||!map.getBounds().intersects(bounds))continue;
  visible.add(tile.file);
  if(!slopeImages.has(tile.file)){
   const layer=L.imageOverlay('datos/pendiente/'+tile.file,bounds,{
     pane:'pendiente',opacity:alpha,interactive:false,alt:'Pendiente ICV 2018'
   }).addTo(map);
   layer.on('error',()=>status('Error cargando tesela de pendiente '+tile.file));
   slopeImages.set(tile.file,layer);
  }
 }
 for(const [name,layer] of slopeImages){
  if(!visible.has(name)){map.removeLayer(layer);slopeImages.delete(name);}
 }
}
function updateSlope(){displaySlope();drawLegend();}
function kmlFor(items){
 function xml(s){return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
 let xmlText='<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>MetVlc · puntos calientes VIIRS</name>';
 for(const f of items){
  const xy=f.geometry.coordinates,p=f.properties||{};
  xmlText+='<Placemark><name>VIIRS '+xml(p.satelite)+'</name><description>'+
   xml('Fecha UTC: '+p.fecha_utc+' | FRP MW: '+(p.frp_mw??'N/D'))+
   '</description><Point><coordinates>'+xy[0]+','+xy[1]+',0</coordinates></Point></Placemark>';
 }
 return xmlText+'</Document></kml>';
}
function download(items,filename){
 if(!items.length){status('No hay puntos que exportar en esta selección.');return;}
 const blob=new Blob([kmlFor(items)],{type:'application/vnd.google-earth.kml+xml;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
}
map.on('click',e=>{
 if(!selectMode)return;
 if(!firstCorner){firstCorner=e.latlng;$('selection-info').textContent='Marca la esquina opuesta.';return;}
 const bounds=L.latLngBounds(firstCorner,e.latlng);
 rectangle=L.rectangle(bounds,{color:'#1675a6',weight:2,fillOpacity:.07}).addTo(map);
 selected=points.filter(f=>f.geometry?.type==='Point'&&bounds.contains([f.geometry.coordinates[1],f.geometry.coordinates[0]]));
 $('download-selected').disabled=selected.length===0;
 $('selection-info').textContent=selected.length+' puntos seleccionados para descargar en KML.';
 selectMode=false;firstCorner=null;$('select-area').textContent='Seleccionar área';
});
map.on('moveend',()=>{displayFuel();displaySlope();});
$('period').addEventListener('change',()=>{resetSelection();loadHotspots();});
$('reload').addEventListener('click',()=>{resetSelection();loadHotspots();});
$('show-hotspots').addEventListener('change',drawPoints);
$('show-fuel').addEventListener('change',toggleFuel);
$('show-slope').addEventListener('change',updateSlope);
$('basemap').addEventListener('change',()=>{
 map.removeLayer(activeBase);activeBase=baseMaps[$('basemap').value];activeBase.addTo(map);activeBase.bringToBack();
});
$('opacity').addEventListener('input',()=>{
 alpha=Number($('opacity').value)/100;$('opacity-value').textContent=$('opacity').value+' %';
 for(const image of fuelImages.values())image.setOpacity(alpha);
 for(const image of slopeImages.values())image.setOpacity(alpha);
});
$('download-all').addEventListener('click',()=>download(points,'hotspots_'+$('period').value+'.kml'));
$('download-selected').addEventListener('click',()=>download(selected,'hotspots_seleccion_'+$('period').value+'.kml'));
$('select-area').addEventListener('click',()=>{
 if(selectMode){resetSelection();return;}
 resetSelection();selectMode=true;$('select-area').textContent='Cancelar selección';
 $('selection-info').textContent='Pulsa sobre la primera esquina del área.';
});
async function loadBoundary(){
 try{
  const geo=await getJSON('datos/comunitat_valenciana.geojson');
  const border=L.geoJSON(geo,{interactive:false,style:{color:'#194f79',weight:1.7,fillOpacity:0}}).addTo(map);
  const bounds=border.getBounds();if(bounds.isValid())map.fitBounds(bounds.pad(.03));
 }catch(e){status('No se pudo cargar límite geográfico: '+e.message);}
}
drawLegend();loadHotspots();loadBoundary();prepareSlope();
