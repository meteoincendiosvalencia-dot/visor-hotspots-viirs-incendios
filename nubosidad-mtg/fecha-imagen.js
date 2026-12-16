/* Fecha real de la imagen EUMETView.
   Lee la dimensión TIME del WMS y solo muestra la fecha cuando la imagen
   solicitada explícitamente con esa marca temporal se haya cargado. */
(()=>{
 'use strict';
 const el=document.getElementById('observation-time');
 const capabilityURL='https://view.eumetsat.int/geoserver/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetCapabilities';
 const workerTimeURL='https://metvlc-avamet-update.miguegolas.workers.dev/api/eumetview/time';
 const ISO=/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i;
 let doc=null,promise=null,lastAttempt=0,sequence=0;
 const setText=t=>{if(el)el.textContent=t;};
 const child=(node,tag)=>Array.from(node?.children||[]).find(e=>e.localName===tag)||null;
 function formatDate(time){
  const d=new Date(time);
  if(!Number.isFinite(d.getTime()))return 'Fecha de imagen no disponible';
  const date=d.toLocaleString('es-ES',{
   timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',year:'numeric',
   hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  });
  const age=Math.floor((Date.now()-d.getTime())/3600000);
  return 'Imagen: '+date+' h (España)'+(age>=2?' · hace '+age+' h':'');
 }
 function selectLatest(xml,name){
  if(!xml)return null;
  let target=null;
  for(const node of xml.getElementsByTagName('*')){
   if(node.localName==='Layer'&&child(node,'Name')?.textContent?.trim()===name){
    target=node;break;
   }
  }
  if(!target)return null;
  let dim=null;
  for(let n=target;n&&n.localName==='Layer';n=n.parentElement){
   dim=Array.from(n.children||[]).find(x=>
    (x.localName==='Extent'||x.localName==='Dimension')&&
    (x.getAttribute('name')||'').toLowerCase()==='time');
   if(dim)break;
  }
  if(!dim)return null;
  const times=[];
  for(const item of (dim.textContent||'').trim().split(',')){
   const parts=item.trim().split('/');
   const candidate=parts.length===3?parts[1]:parts.length===1?parts[0]:null;
   if(candidate&&ISO.test(candidate))times.push(candidate);
  }
  const defaultTime=(dim.getAttribute('default')||'').trim();
  if(ISO.test(defaultTime))times.push(defaultTime);
  const ceiling=Date.now()+5*60000;
  return times.map(source=>({source,date:Date.parse(source)}))
   .filter(t=>Number.isFinite(t.date)&&t.date<=ceiling)
   .sort((a,b)=>b.date-a.date)[0]?.source||null;
 }
 async function capabilities(){
  if(doc&&Date.now()-lastAttempt<120000)return doc;
  if(!doc&&lastAttempt&&Date.now()-lastAttempt<120000)return null;
  if(promise)return promise;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12000);
  promise=(async()=>{
   try{
    const response=await fetch(capabilityURL,{
     method:'GET',mode:'cors',cache:'no-store',signal:controller.signal
    });
    if(!response.ok)throw Error('GetCapabilities HTTP '+response.status);
    const parsed=new DOMParser().parseFromString(await response.text(),'application/xml');
    if(!parsed.documentElement||parsed.querySelector('parsererror'))
     throw Error('XML de GetCapabilities inválido');
    doc=parsed;return doc;
   }catch(error){
    doc=null;console.warn('EUMETView: fecha WMS no comprobable',error);return null;
   }finally{
    lastAttempt=Date.now();clearTimeout(timeout);promise=null;
   }
  })();
  return promise;
 }
 async function workerTime(name){
  const r=await fetch(workerTimeURL+'?layer='+encodeURIComponent(name),{
   method:'GET',mode:'cors',cache:'no-store'
  });
  if(!r.ok)throw Error('Worker HTTP '+r.status);
  const data=await r.json();
  if(!data.ok||data.layer!==name||typeof data.observation_utc!=='string'||
     !ISO.test(data.observation_utc))throw Error('TIME del Worker inválido');
  const ms=Date.parse(data.observation_utc);
  if(!Number.isFinite(ms)||ms>Date.now()+5*60000)throw Error('TIME fuera de rango');
  return data.observation_utc;
 }
 async function refreshLayer(){
  const productId=document.getElementById('product')?.value;
  const product=PRODUCTS[productId];
  const check=++sequence;
  if(!product||!document.getElementById('show-product')?.checked){
   setText('Capa oculta');return;
  }
  setText('Fecha de imagen: verificando…');
  let time=null;
  let workerError=null;
  try{
   time=await workerTime(product.layer);
  }catch(error){workerError=error;console.warn('Worker de TIME no disponible:',error);}
  // Compatibilidad: intentar EUMETView directo si el Worker no está publicado.
  if(!time){
   const xml=await capabilities();
   time=selectLatest(xml,product.layer);
  }
  if(check!==sequence||document.getElementById('product')?.value!==productId||
     !document.getElementById('show-product')?.checked)return;
  if(!time){
   selectedObservationTime=null;
   const pendingWorker=/HTTP (404|405)/.test(String(workerError));
   setText(pendingWorker
    ?'Fecha no disponible · pendiente de publicar la ruta de Cloudflare'
    :'Fecha de imagen no disponible · sin metadatos temporales verificables');
   return;
  }
  // Fijar TIME en GetMap. Mostrar la fecha solo tras cargar la imagen.
  selectedObservationTime=time;
  requestWMS('cloud',product.layer,'mtg-cloud',opacity,time);
  setText('Imagen fechada: cargando…');
 }
 function reset(){
  doc=null;lastAttempt=0;
 }
 window.MetVlcObservation={
  refreshLayer,reset,
  hidden(){sequence++;setText('Capa oculta');},
  verifyPending(){sequence++;setText('Fecha de imagen: verificando…');},
  loaded(time){if(time)setText(formatDate(time));},
  unverified(){setText('Fecha de imagen no verificada');}
 };
 refreshLayer();
})();