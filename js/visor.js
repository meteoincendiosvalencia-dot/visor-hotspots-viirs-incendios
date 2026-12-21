'use strict';
const $=id=>document.getElementById(id);
let FUEL_TILES='https://meteoincendiosvalencia-dot.github.io/visor-vegetacion/assets/scott/cv25/color/';
const map=L.map('map',{center:[39.35,-0.5],zoom:8,preferCanvas:true});
// WMTS oficial de máxima actualidad. Matriz GoogleMapsCompatible, teselas de 256 px.
const baseMaps={
 ortofoto:L.tileLayer('https://terramapas.icv.gva.es/mapabase_ortofoto/wmts/1.0.0/01_8bits_01_RGB_05_PNG/default/GMEPSG3857/{z}/{y}/{x}.png',{maxZoom:20,maxNativeZoom:20,tileSize:256,noWrap:true,bounds:[[37.43,-1.87],[41.10,1.05]],updateWhenIdle:true,attribution:'© Institut Cartogràfic Valencià · Ortofoto de máxima actualidad (CC BY 4.0)'}),
 osm:L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}),
 imagery:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'© Esri'}),
 terrain:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',{maxZoom:17,attribution:'© Esri'})
};
let activeBase=baseMaps.osm.addTo(map);
const baseStatus=$('basemap-status');
baseMaps.ortofoto.on('loading',()=>{if(activeBase===baseMaps.ortofoto){baseStatus.hidden=true;baseStatus.textContent='';}});
baseMaps.ortofoto.on('tileerror',()=>{if(activeBase===baseMaps.ortofoto){baseStatus.textContent='No se han podido cargar todas las teselas de la ortofoto ICV.';baseStatus.hidden=false;}});
L.control.scale({imperial:false}).addTo(map);
map.createPane('combustible');map.getPane('combustible').style.zIndex=410;map.getPane('combustible').style.pointerEvents='none';
map.createPane('pendiente');map.getPane('pendiente').style.zIndex=420;map.getPane('pendiente').style.pointerEvents='none';
map.createPane('ndmi');map.getPane('ndmi').style.zIndex=430;map.getPane('ndmi').style.pointerEvents='none';
map.createPane('cv-outline');map.getPane('cv-outline').style.zIndex=610;map.getPane('cv-outline').style.pointerEvents='none';
map.createPane('rayos');map.getPane('rayos').style.zIndex=650;
const dots=L.layerGroup().addTo(map);
const ageLegend=[['0–6 horas','#e7282a'],['6–24 horas','#f58b20'],['24–48 horas','#e8c43c'],['48–72 horas','#698ba4'],['72 horas–7 días','#80748c']];
let points=[],manifest=null,fuel=null,fuelImages=new Map(),slopeManifest=null,slopeImages=new Map();
let ndmiOverlay=null,ndmiManifest=null,ndmiRequest=0;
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
 $('selection-info').textContent='';
 $('selection-info').hidden=true;
}
async function loadHotspots(){
 const seq=++fetchSeq,period=$('period').value;status('Cargando puntos calientes '+period+'...');
 try{
  const result=await Promise.all([getJSON('datos/hotspots/manifest_hotspots.json'),getJSON('datos/hotspots/hotspots_'+period+'.geojson')]);
  if(seq!==fetchSeq)return;
  manifest=result[0];const data=result[1];
  if(manifest.status!=='published'){
   points=[];drawPoints();updatePolygonStatistics();
   status('Pendiente de la primera actualización real con NASA FIRMS desde GitHub.');
   return;
  }
  if(data.type!=='FeatureCollection'||!Array.isArray(data.features))throw Error('GeoJSON no válido');
  points=data.features;drawPoints();updatePolygonStatistics();
  document.dispatchEvent(new CustomEvent('metvlc:publication',{detail:{type:'viirs',capturedAt:manifest.captured_at}}));
  status(points.length+' detecciones · '+$('period').selectedOptions[0].text+
    (points.length===0?'. No constan detecciones publicadas en este periodo; esto no descarta incendios.':''));
 }catch(e){if(seq===fetchSeq){points=[];drawPoints();updatePolygonStatistics();status('No se pudieron leer las detecciones: '+e.message);}}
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
 if(ndmiManifest&&$('show-ndmi').checked){
  markup+='<hr><div class="legend-title">NDMI · Humedad de la vegetación</div><p class="note">Sentinel-2 · Datos: '+escapeHtml(ndmiManifest.data_date||'Sin fecha')+' · '+escapeHtml(ndmiManifest.clip_scope||'Provincia de Valencia')+'</p>';
  for(const item of ndmiManifest.legend){
   markup+='<div class="legend-row"><i class="swatch" style="background:'+escapeHtml(item.color)+'"></i><span>'+escapeHtml(item.label)+'</span></div>';
  }
 }
 $('legend-contents').innerHTML=markup;
}
// El visor de vegetación es la fuente única: no se vuelven a calcular los índices.
async function toggleNDMI(){
 const seq=++ndmiRequest;
 if(ndmiOverlay){map.removeLayer(ndmiOverlay);ndmiOverlay=null;}
 ndmiManifest=null;drawLegend();
 if(!$('show-ndmi').checked)return;
 try{
  const path='https://meteoincendiosvalencia-dot.github.io/visor-vegetacion/assets/indices/ndmi/';
  const m=await getJSON(path+'manifest.json');
  if(seq!==ndmiRequest||!$('show-ndmi').checked)return;
  if(m.id!=='ndmi'||m.status!=='published'||m.image_crs!=='EPSG:3857'||!Array.isArray(m.bounds_wgs84)||m.bounds_wgs84.length!==4||!m.bounds_wgs84.every(Number.isFinite)||!Array.isArray(m.legend)||!m.legend.every(c=>/^#[0-9a-f]{6}$/i.test(c.color))||m.image!=='map.png')throw Error('Manifiesto NDMI no válido');
  const [west,south,east,north]=m.bounds_wgs84;
  if(west>=east||south>=north)throw Error('Extensión NDMI incorrecta');
  const version=encodeURIComponent(m.generated_utc||((m.data_date||'1')+'-'+(m.style_version||'original')));
  const overlay=L.imageOverlay(path+m.image+'?v='+version,[[south,west],[north,east]],{pane:'ndmi',opacity:alpha,interactive:false,alt:'NDMI · Humedad de la vegetación'});
  overlay.on('error',()=>{
   if(seq!==ndmiRequest)return;
   map.removeLayer(overlay);ndmiOverlay=null;ndmiManifest=null;$('show-ndmi').checked=false;drawLegend();
   status('No se pudo cargar la imagen NDMI.');
  });
  ndmiManifest=m;ndmiOverlay=overlay;overlay.addTo(map);drawLegend();
 }catch(e){
  if(seq!==ndmiRequest)return;
  $('show-ndmi').checked=false;ndmiManifest=null;drawLegend();status('NDMI no disponible: '+e.message);
 }
}
async function toggleFuel(){
 if(!$('show-fuel').checked){displayFuel();drawLegend();return;}
 try{
  if(!fuel){try{fuel=await getJSON('https://meteoincendiosvalencia-dot.github.io/visor-vegetacion/assets/scott/cv25/manifest.json');}catch(e){FUEL_TILES='https://meteoincendiosvalencia-dot.github.io/visor-vegetacion/assets/scott/color/';fuel=await getJSON('datos/scott_manifest.json');}}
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

// ─────────────────────────────────────────────────────────────
// Perímetro manual: sólo en navegador, sin consultar FIRMS.
// Área planimétrica geodésica aproximada; no interpreta las
// detecciones VIIRS como perímetro real ni confirma zona quemada.
// ─────────────────────────────────────────────────────────────
map.createPane('perimetro-manual');
map.getPane('perimetro-manual').style.zIndex=625;
map.getPane('perimetro-manual').style.pointerEvents='none';
map.createPane('perimetro-vertices');
map.getPane('perimetro-vertices').style.zIndex=680;

const polygonGeo=window.MetVlcPerimeter;
const vertexIcon=L.divIcon({
 className:'perimeter-vertex',
 html:'',
 iconSize:[18,18],
 iconAnchor:[9,9]
});
const hectareFormat=new Intl.NumberFormat('es-ES',{minimumFractionDigits:2,maximumFractionDigits:2});
const polygonVertices=[];
const polygonMarkers=[];
let polygonLine=null,polygonDrawing=false,polygonClosed=false;

function polygonIsValid(){
 return polygonVertices.length>=3&&polygonGeo.isSimplePolygon(polygonVertices);
}
function pointsInManualPolygon(){
 if(!polygonIsValid()||!manifest||manifest.status!=='published')return null;
 let count=0;
 for(const f of points){
  if(f.geometry?.type!=='Point')continue;
  const [lon,lat]=f.geometry.coordinates||[];
  if(Number.isFinite(lon)&&Number.isFinite(lat)&&polygonGeo.includesPoint({lat,lng:lon},polygonVertices))count++;
 }
 return count;
}
function updatePolygonStatistics(){
 const valid=polygonIsValid();
 const n=polygonVertices.length;
 $('close-perimeter').disabled=!polygonDrawing||!valid;
 $('undo-perimeter').disabled=!polygonDrawing||n===0;
 $('clear-perimeter').disabled=n===0;
 $('export-perimeter-geojson').disabled=!polygonClosed||!valid;
 $('export-perimeter-kml').disabled=!polygonClosed||!valid;
 $('perimeter-metrics').hidden=!valid;
 if(valid){
  const area=polygonGeo.areaM2(polygonVertices);
  $('perimeter-area-label').textContent=polygonClosed?'Superficie delimitada (ha)':'Superficie provisional (ha)';
  $('perimeter-hectares').textContent=hectareFormat.format(area/10000)+' ha';
  $('perimeter-km2').textContent=hectareFormat.format(area/1000000)+' km²';
  $('perimeter-length').textContent=hectareFormat.format(polygonGeo.perimeterM(polygonVertices)/1000)+' km';
  const count=pointsInManualPolygon();
  $('perimeter-hotspots').textContent=count===null?'Sin datos':String(count);
  $('perimeter-points-label').textContent='Detecciones VIIRS incluidas · '+$('period').selectedOptions[0].text;
 }
 $('perimeter-instructions').hidden=!polygonDrawing;
 if(polygonDrawing){
  $('perimeter-instructions').textContent=
   n<3?'Marca 3 vértices como mínimo · '+n+'/3':
   valid?'Vértices: '+n+' · Cierra el polígono':
         'Hay lados cruzados · corrige los vértices';
 }
}
function redrawManualPolygon(){
 if(polygonLine){map.removeLayer(polygonLine);polygonLine=null;}
 const n=polygonVertices.length;
 if(n>=2){
  const isValid=polygonIsValid();
  const options={pane:'perimetro-manual',interactive:false,color:isValid?'#cc3426':'#9a2c46',
    weight:3,opacity:1,fillColor:'#f04e40',fillOpacity:0.14,
    dashArray:isValid?null:'6 5'};
  polygonLine=n>=3?
   L.polygon(polygonVertices,options).addTo(map):
   L.polyline(polygonVertices,options).addTo(map);
 }
 updatePolygonStatistics();
}
function polygonAddVertex(latlng){
 if(!polygonDrawing||polygonVertices.length>=500)return;
 const i=polygonVertices.length;
 polygonVertices.push(L.latLng(latlng));
 const marker=L.marker(latlng,{icon:vertexIcon,pane:'perimetro-vertices',
   draggable:true,autoPan:true,bubblingMouseEvents:false,
   title:'Vértice '+(i+1)+' · arrastrar para ajustar el perímetro'}).addTo(map);
 let lastGood=marker.getLatLng();
 marker.on('dragstart',()=>{lastGood=marker.getLatLng();});
 marker.on('drag',()=>{
  polygonVertices[i]=marker.getLatLng();
  redrawManualPolygon();
 });
 marker.on('dragend',()=>{
  if(polygonClosed&&!polygonIsValid()){
   marker.setLatLng(lastGood);polygonVertices[i]=lastGood;
   redrawManualPolygon();
   $('perimeter-instructions').textContent='Movimiento inválido; vértice restaurado';
   $('perimeter-instructions').hidden=false;
  }
 });
 polygonMarkers.push(marker);
 redrawManualPolygon();
}
function polygonClear(){
 polygonDrawing=false;polygonClosed=false;polygonVertices.length=0;
 for(const m of polygonMarkers)map.removeLayer(m);
 polygonMarkers.length=0;
 if(polygonLine){map.removeLayer(polygonLine);polygonLine=null;}
 map.getContainer().classList.remove('perimeter-drawing');
 $('select-area').disabled=false;
 $('draw-perimeter').textContent='Dibujar polígono';
 $('perimeter-instructions').textContent='';
 $('perimeter-instructions').hidden=true;
 updatePolygonStatistics();
}
function polygonStart(){
 polygonClear();
 resetSelection();
 polygonDrawing=true;
 $('draw-perimeter').textContent='Cancelar dibujo';
 $('select-area').disabled=true;
 map.getContainer().classList.add('perimeter-drawing');
 updatePolygonStatistics();
}
function polygonFinish(){
 if(!polygonDrawing||!polygonIsValid())return;
 polygonDrawing=false;polygonClosed=true;
 $('draw-perimeter').textContent='Dibujar nuevo polígono';
 $('select-area').disabled=false;
 map.getContainer().classList.remove('perimeter-drawing');
 redrawManualPolygon();
}
function polygonUndo(){
 if(!polygonDrawing||!polygonVertices.length)return;
 polygonVertices.pop();
 map.removeLayer(polygonMarkers.pop());
 redrawManualPolygon();
}
function polygonFeature(){
 if(!polygonClosed||!polygonIsValid())return null;
 const area=polygonGeo.areaM2(polygonVertices);
 return {type:'Feature',
  properties:{
   nombre:'Perímetro dibujado manualmente · superficie estimada',
   tipo:'estimacion_manual_planimetrica',
   area_m2:Math.round(area),
   area_ha:Math.round(area/10)/1000,
   area_km2:Math.round(area/10000)/100,
   longitud_km:Math.round(polygonGeo.perimeterM(polygonVertices)/10)/100,
   detecciones_viirs_en_poligono:pointsInManualPolygon(),
   periodo_viirs:$('period').value,
   consulta_viirs_utc:manifest?.captured_at||null,
   creado_utc:new Date().toISOString(),
   advertencia:'Polígono manual estimado. No es perímetro ni área quemada verificados por satélite.'
  },
  geometry:{type:'Polygon',coordinates:[polygonGeo.geojsonRing(polygonVertices)]}
 };
}
function saveManualPolygon(text,mime,filename){
 const blob=new Blob([text],{type:mime});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function polygonExportGeoJSON(){
 const f=polygonFeature();if(!f)return;
 saveManualPolygon(JSON.stringify({type:'FeatureCollection',features:[f]},null,2),
  'application/geo+json;charset=utf-8','perimetro_manual_viirs.geojson');
}
function polygonExportKML(){
 const f=polygonFeature();if(!f)return;
 const p=f.properties;
 const coordinates=f.geometry.coordinates[0].map(x=>x[0]+','+x[1]+',0').join(' ');
 const kml='<?xml version="1.0" encoding="UTF-8"?>'+
  '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>MetVlc · Perímetro manual estimado</name>'+
  '<Placemark><name>Superficie estimada: '+p.area_ha.toFixed(2)+' ha</name>'+
  '<description>Perímetro trazado manualmente. No es una superficie quemada confirmada.</description>'+
  '<ExtendedData><Data name="area_ha"><value>'+p.area_ha+'</value></Data>'+
  '<Data name="perimetro_km"><value>'+p.longitud_km+'</value></Data>'+
  '<Data name="detecciones_viirs"><value>'+(p.detecciones_viirs_en_poligono??'Sin datos')+'</value></Data></ExtendedData>'+
  '<Style><LineStyle><color>ff2634cc</color><width>3</width></LineStyle>'+
  '<PolyStyle><color>442634cc</color></PolyStyle></Style>'+
  '<Polygon><outerBoundaryIs><LinearRing><coordinates>'+coordinates+
  '</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>';
 saveManualPolygon(kml,'application/vnd.google-earth.kml+xml;charset=utf-8','perimetro_manual_viirs.kml');
}
$('draw-perimeter').addEventListener('click',()=>{if(polygonDrawing)polygonClear();else polygonStart();});
$('close-perimeter').addEventListener('click',polygonFinish);
$('undo-perimeter').addEventListener('click',polygonUndo);
$('clear-perimeter').addEventListener('click',polygonClear);
$('export-perimeter-geojson').addEventListener('click',polygonExportGeoJSON);
$('export-perimeter-kml').addEventListener('click',polygonExportKML);
updatePolygonStatistics();

map.on('click',e=>{
 if(polygonDrawing){polygonAddVertex(e.latlng);return;}
 if(!selectMode)return;
 if(!firstCorner){firstCorner=e.latlng;$('selection-info').textContent='Marca la segunda esquina';return;}
 const bounds=L.latLngBounds(firstCorner,e.latlng);
 rectangle=L.rectangle(bounds,{color:'#1675a6',weight:2,fillOpacity:.07}).addTo(map);
 selected=points.filter(f=>f.geometry?.type==='Point'&&bounds.contains([f.geometry.coordinates[1],f.geometry.coordinates[0]]));
 $('download-selected').disabled=selected.length===0;
 $('selection-info').textContent=selected.length+' puntos seleccionados';
 $('selection-info').hidden=false;
 selectMode=false;firstCorner=null;$('select-area').textContent='Seleccionar área';
});
map.on('moveend',()=>{displayFuel();displaySlope();});
$('period').addEventListener('change',()=>{resetSelection();loadHotspots();});
$('reload').addEventListener('click',()=>{resetSelection();loadHotspots();});
$('show-hotspots').addEventListener('change',drawPoints);
$('show-fuel').addEventListener('change',toggleFuel);
$('show-ndmi').addEventListener('change',toggleNDMI);
$('show-slope').addEventListener('change',updateSlope);
$('basemap').addEventListener('change',()=>{
 baseStatus.hidden=true;baseStatus.textContent='';
 map.removeLayer(activeBase);activeBase=baseMaps[$('basemap').value];activeBase.addTo(map);activeBase.bringToBack();
});
$('opacity').addEventListener('input',()=>{
 alpha=Number($('opacity').value)/100;$('opacity-value').textContent=$('opacity').value+' %';
 for(const image of fuelImages.values())image.setOpacity(alpha);
 for(const image of slopeImages.values())image.setOpacity(alpha);
 if(ndmiOverlay)ndmiOverlay.setOpacity(alpha);
});
$('download-all').addEventListener('click',()=>download(points,'hotspots_'+$('period').value+'.kml'));
$('download-selected').addEventListener('click',()=>download(selected,'hotspots_seleccion_'+$('period').value+'.kml'));
$('select-area').addEventListener('click',()=>{
 if(selectMode){resetSelection();return;}
 resetSelection();selectMode=true;$('select-area').textContent='Cancelar selección';
 $('selection-info').textContent='Marca dos esquinas';
 $('selection-info').hidden=false;
});
async function loadBoundary(){
 try{
  const geo=await getJSON('datos/comunitat_valenciana.geojson');
  L.geoJSON(geo,{pane:'cv-outline',interactive:false,style:{color:'#ffffff',weight:5,opacity:.9,fill:false}}).addTo(map);
  const border=L.geoJSON(geo,{pane:'cv-outline',interactive:false,style:{color:'#14557e',weight:2.5,opacity:1,fill:false}}).addTo(map);
  const bounds=border.getBounds();if(bounds.isValid())map.fitBounds(bounds.pad(.03));
 }catch(e){status('No se pudo cargar límite geográfico: '+e.message);}
}
drawLegend();loadHotspots();loadBoundary();prepareSlope();
