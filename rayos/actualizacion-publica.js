/* Acciones manuales SIGIF: no hay cron ni credenciales en el navegador.
   Requiere activar /api/update/rayos en el Worker Cloudflare existente. */
(()=>{
 'use strict';
 const button=document.getElementById('public-update-rayos');
 const info=document.getElementById('public-update-rayos-status');
 if(!button||!info)return;
 button.addEventListener('click',async()=>{
  if(button.disabled)return;
  button.disabled=true;
  info.hidden=false;
  info.textContent='Enviando solicitud de actualización…';
  try{
   const r=await fetch('https://metvlc-avamet-update.miguegolas.workers.dev/api/update/rayos',{
    method:'POST',headers:{'Content-Type':'application/json'},body:'{}',cache:'no-store'
   });
   let payload={};
   try{payload=await r.json();}catch(_error){/* Respuesta no JSON */ }
   if(r.status===202&&payload.ok===true){
    info.textContent='Solicitud aceptada. La actualización puede tardar 2–3 minutos. Después pulsa «Cargar últimos datos». Un KMZ sin impactos no genera datos nuevos.';
   }else if(r.status===429){
    const sec=Number(payload.retry_after_seconds);
    info.textContent=Number.isFinite(sec)&&sec>0
     ?'Actualización reciente. Inténtalo en '+Math.ceil(sec/60)+' min.'
     :'Límite de actualizaciones alcanzado. Inténtalo más tarde.';
   }else if(r.status===404||r.status===405){
    info.textContent='Pendiente de activar la ruta de rayos en Cloudflare.';
   }else if(r.status===403){
    info.textContent='Cloudflare no admite el origen del visor. Revisa su configuración.';
   }else{
    info.textContent=typeof payload.message==='string'&&payload.message.length<160
     ?payload.message:'No se pudo iniciar la actualización ('+r.status+').';
   }
  }catch(_error){
   info.textContent='No hay conexión con el servicio de actualización. Revisa Cloudflare.';
  }finally{button.disabled=false;}
 });
})();