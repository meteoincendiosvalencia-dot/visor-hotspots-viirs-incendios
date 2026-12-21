/* Acciones manuales SIGIF: no hay cron ni credenciales en el navegador.
   Requiere activar /api/update/rayos en el Worker Cloudflare existente. */
(()=>{
 'use strict';
 const button=document.getElementById('public-update-rayos');
 const info=document.getElementById('public-update-rayos-status');
 if(!button||!info)return;
// Cuenta atrás local: no consulta el estado de GitHub ni solicita datos.
 function setupUpdateTimers(ops){
  const seconds=180,waits=new Map(),views=new Map();
  const style=document.createElement('style');
  style.textContent='.metvlc-wait{display:grid;gap:6px;border:1px solid #c9dbe7;border-radius:8px;background:#f0f7fb;padding:8px;margin:6px 0;color:#23455c;font-size:11px;line-height:1.35}.metvlc-wait[hidden]{display:none}.metvlc-wait-row{display:flex;align-items:center;justify-content:space-between;gap:8px}.metvlc-wait strong{font-size:15px;white-space:nowrap;font-variant-numeric:tabular-nums;color:#155e86}.metvlc-wait progress{display:block;width:100%;height:7px;accent-color:#155e86}.metvlc-wait[data-state=ready]{background:#fff8e7;border-color:#e4cc94;color:#745318}.metvlc-wait[data-state=ready] progress{accent-color:#ad7c13}.metvlc-wait[data-state=done]{background:#edf6ed;border-color:#b9d6bd;color:#245536}.metvlc-wait[data-state=done] progress,.metvlc-wait[data-state=done] strong{display:none}';
  document.head.append(style);
  for(const op of ops){
   const info=document.getElementById(op.statusId);
   if(!info||!document.getElementById(op.id))continue;
   const box=document.createElement('div');box.className='metvlc-wait';box.hidden=true;
   const row=document.createElement('div');row.className='metvlc-wait-row';
   const label=document.createElement('span');label.setAttribute('role','status');label.setAttribute('aria-live','polite');
   const clock=document.createElement('strong');clock.setAttribute('aria-hidden','true');
   const bar=document.createElement('progress');bar.max=seconds;bar.value=0;bar.setAttribute('aria-label','Tiempo de espera estimado');
   row.append(label,clock);box.append(row,bar);info.after(box);
   if(!views.has(op.type))views.set(op.type,[]);
   views.get(op.type).push({box,label,clock,bar});
  }
  const key=type=>'metvlc-update-wait-v1:'+type;
  function save(type,record){try{if(record)sessionStorage.setItem(key(type),JSON.stringify(record));else sessionStorage.removeItem(key(type));}catch(_error){}}
  function message(view,text){if(view.label.textContent!==text)view.label.textContent=text;}
  function paint(type){
   const w=waits.get(type);if(!w)return;
   const left=Math.max(0,Math.min(seconds,Math.ceil((w.until-Date.now())/1000)));
   for(const v of views.get(type)||[]){
    v.box.hidden=false;v.box.dataset.state=left?'waiting':'ready';v.bar.value=seconds-left;
    v.clock.textContent=left?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'';
    message(v,left?'Solicitud aceptada · espera estimada':'Tiempo estimado cumplido. Pulsa «'+(type==='rayos'?'Cargar últimos datos':'Cargar última captura')+'» para comprobar los datos.');
   }
   if(!left&&w.interval!==null){clearInterval(w.interval);w.interval=null;}
  }
  function start(type,requestedAt,record){
   const old=waits.get(type);if(old&&old.interval!==null)clearInterval(old.interval);
   record=record||{requestedAt,until:Date.now()+seconds*1000};
   const w={...record,interval:null};waits.set(type,w);save(type,record);
   if(w.until>Date.now())w.interval=setInterval(()=>paint(type),1000);
   paint(type);
  }
  document.addEventListener('metvlc:publication',event=>{
   const {type,capturedAt}=event.detail||{},w=waits.get(type);if(!w)return;
   const captured=Date.parse(capturedAt);
   if(Number.isFinite(captured)&&captured>=w.requestedAt){
    if(w.interval!==null)clearInterval(w.interval);
    waits.delete(type);save(type,null);
    for(const v of views.get(type)||[]){v.box.dataset.state='done';message(v,'Nueva captura comprobada.');}
   }else if(Date.now()>=w.until){
    for(const v of views.get(type)||[])message(v,'Todavía no hay una captura nueva. Vuelve a cargar los datos en unos instantes.');
   }
  });
  for(const type of views.keys()){
   try{
    const r=JSON.parse(sessionStorage.getItem(key(type))||'null');
    if(r&&Number.isFinite(r.requestedAt)&&Number.isFinite(r.until)&&r.until<=Date.now()+seconds*1000&&Date.now()-r.until<15*60000)start(type,r.requestedAt,r);
    else save(type,null);
   }catch(_error){}
  }
  return start;
 }
 const startWait=setupUpdateTimers([{id:'public-update-rayos',statusId:'public-update-rayos-status',type:'rayos'}]);
 button.addEventListener('click',async()=>{
  if(button.disabled)return;
  const requestedAt=Date.now();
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
    info.hidden=true;info.textContent='';startWait('rayos',requestedAt);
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