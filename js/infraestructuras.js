'use strict';
// Terramapas ICV: WMS 1.3.0, EPSG:3857, CC BY 4.0 Generalitat Valenciana.
// No consultas cuando todas las capas están desactivadas.
(()=>{
 const root='https://terramapas.icv.gva.es/';
 const plans=root+'0509_PlanificacionPPIFDF?language=spa';
 const inventory=root+'0509_InfraestructurasPIF?language=spa';
 const definitions=[
  {id:'infra-depositos',title:'Depósitos de agua',url:inventory,name:'Depositos',z:490},
  {id:'infra-cortafuegos',title:'Cortafuegos · Planes forestales',url:plans,name:'Cortafuegos.AreasCortafuegos',z:460},
  {id:'infra-cortafuegos-ia',title:'Cortafuegos · IA 2023',url:inventory,name:'AreasCortafuegos',z:465},
  {id:'infra-viales',title:'Red viaria forestal',url:plans,name:'Viales.VialesActual',z:470}
 ];
 const legend=document.getElementById('infra-legend');
 const feedback=document.getElementById('infra-status');
 const opacity=document.getElementById('opacity');
 const active=()=>definitions.filter(d=>d.input.checked);
 function showStatus(){
  const failures=active().filter(d=>d.failed).map(d=>d.title);
  feedback.hidden=!failures.length;
  feedback.textContent=failures.length?'Error de carga ICV: '+failures.join(', ')+'. Desactiva y activa la capa para reintentar.':'';
 }
 const heading=document.createElement('div');
 heading.className='legend-title';heading.textContent='Infraestructuras forestales · ICV';
 legend.append(heading);
 for(const d of definitions){
  d.input=document.getElementById(d.id);
  d.input.checked=false;
  const pane=map.createPane(d.id);
  pane.style.zIndex=String(d.z);pane.style.pointerEvents='none';
  d.details=document.createElement('details');d.details.hidden=true;
  const summary=document.createElement('summary');summary.textContent=d.title;d.details.append(summary);
  const img=document.createElement('img');img.alt='Simbología oficial ICV: '+d.title;
  img.addEventListener('error',()=>{img.hidden=true;d.details.append(document.createTextNode(' Leyenda oficial no disponible.'));},{once:true});
  d.details.append(img);
  d.details.addEventListener('toggle',()=>{
   if(!d.details.open||!d.input.checked||img.hasAttribute('src'))return;
   const params=new URLSearchParams({service:'WMS',version:'1.3.0',request:'GetLegendGraphic',sld_version:'1.1.0',layer:d.name,format:'image/png',STYLE:'default'});
   img.src=d.url+'&'+params.toString();
  });
  legend.append(d.details);
  d.input.addEventListener('change',()=>{
   d.failed=false;
   if(d.input.checked){
    d.layer=L.tileLayer.wms(d.url,{
     layers:d.name,styles:'default',format:'image/png',transparent:true,version:'1.3.0',
     crs:L.CRS.EPSG3857,pane:d.id,opacity:Number(opacity.value)/100,
     tileSize:512,updateWhenIdle:true,keepBuffer:1,bounds:[[37.43,-1.87],[41.10,1.05]],
     attribution:'© Generalitat Valenciana · ICV / Prevención de Incendios Forestales (CC BY 4.0)'
    });
    d.layer.on('loading',()=>{d.failed=false;showStatus();});
    d.layer.on('tileerror',()=>{d.failed=true;showStatus();});
    d.layer.addTo(map);
   }else if(d.layer){
    d.layer.off();map.removeLayer(d.layer);d.layer=null;
   }
   d.details.hidden=!d.input.checked;
   if(!d.input.checked)d.details.open=false;
   legend.hidden=!active().length;showStatus();
  });
 }
 const note=document.createElement('p');note.className='note';
 note.textContent='Inventario y planificación: no confirma agua disponible, accesibilidad ni mantenimiento actuales. IA: detección en imágenes aéreas de 2023.';
 legend.append(note);
 opacity.addEventListener('input',()=>{
  for(const d of active())if(d.layer)d.layer.setOpacity(Number(opacity.value)/100);
 });
})();
