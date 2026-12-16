/* MetVlc · EUMETView WMS 1.3.0.
   La hora visualizada procede de GetCapabilities (TIME) y de GetMap con TIME
   explícito. Ante un fallo de metadatos NO se pide una imagen sin fecha.
   Como alternativa sin proxy, se puede importar manualmente el XML WMS. */
(()=>{
 'use strict';
 const el=document.getElementById('observation-time');
 const fileEl=document.getElementById('capabilities-file');
 const base='https://view.eumetsat.int/geoserver/wms';
 const capabilityURL=base+'?service=WMS&version=1.3.0&request=GetCapabilities';
 const workerTimeURL='https://metvlc-avamet-update.miguegolas.workers.dev/api/eumetview/time';
 const ISO=/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i;
 const clock=()=>Date.now();
 let xmlCache=null,xmlPromise=null,checkedAt=0,seq=0,liSeq=0,manualXML=null;
 let timeSource='WMS';
 const setText=t=>{if(el)el.textContent=t;};
 const child=(node,name)=>Array.from(node?.children||[]).find(x=>x.localName===name)||null;
 function formatDate(time){
  const d=new Date(time);
  if(!Number.isFinite(d.getTime()))return 'Fecha de imagen no disponible';
  const date=d.toLocaleString('es-ES',{
   timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',year:'numeric',
   hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  });
  const min=Math.max(0,Math.floor((clock()-d.getTime())/60000));
  const delay=min>=120?' · ANTIGUA ('+Math.floor(min/60)+' h)':
   min>=60?' · retraso '+min+' min':'';
  return 'Imagen: '+date+' h (España)'+delay+
   (timeSource==='XML local'?' · XML importado':'');
 }
 // WMS 1.3.0 devuelve <Dimension name="time" default="...">inicio/fin/periodo</Dimension>.
 // No se aproxima al reloj: seleccionamos exclusivamente un instante declarado.
 function selectLatest(xml,name){
  if(!xml)return null;
  let layer=null;
  for(const node of xml.getElementsByTagName('*')){
   if(node.localName==='Layer'&&child(node,'Name')?.textContent?.trim()===name){
    layer=node;break;
   }
  }
  if(!layer)return null;
  let dim=null;
  for(let n=layer;n&&n.localName==='Layer';n=n.parentElement){
   dim=Array.from(n.children||[]).find(x=>
    (x.localName==='Dimension'||x.localName==='Extent')&&
    (x.getAttribute('name')||'').toLowerCase()==='time');
   if(dim)break;
  }
  if(!dim)return null;
  const times=[];
  for(const chunk of (dim.textContent||'').trim().split(',')){
   const parts=chunk.trim().split('/');
   const candidate=parts.length===3?parts[1]:parts.length===1?parts[0]:null;
   if(candidate&&ISO.test(candidate))times.push(candidate);
  }
  const def=(dim.getAttribute('default')||'').trim();
  if(ISO.test(def))times.push(def);
  const ceiling=clock()+5*60000;
  return times.map(source=>({source,date:Date.parse(source)}))
   .filter(x=>Number.isFinite(x.date)&&x.date<=ceiling)
   .sort((a,b)=>b.date-a.date)[0]?.source||null;
 }
 function parseCapabilities(text,allowPastedAmpersands=false){
  // Los XML pegados por el navegador pueden incluir enlaces con & sin escapar.
  const source=allowPastedAmpersands
   ?text.replace(/&(?!(?:amp|lt|gt|quot|apos|#(?:\d+|x[\da-f]+));)/gi,'&amp;')
   :text;
  const parsed=new DOMParser().parseFromString(source,'application/xml');
  if(parsed.querySelector('parsererror')||
    parsed.documentElement?.localName!=='WMS_Capabilities')
   throw Error('El archivo no contiene un GetCapabilities WMS válido');
  return parsed;
 }
 async function capabilities(){
  if(xmlCache&&clock()-checkedAt<120000)return xmlCache;
  if(!xmlCache&&checkedAt&&clock()-checkedAt<120000)return null;
  if(xmlPromise)return xmlPromise;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),12000);
  xmlPromise=(async()=>{
   try{
    const r=await fetch(capabilityURL,{
     method:'GET',mode:'cors',cache:'no-store',signal:controller.signal
    });
    if(!r.ok)throw Error('HTTP '+r.status);
    const parsed=parseCapabilities(await r.text());
    xmlCache=parsed;
    return parsed;
   }catch(error){
    console.warn('EUMETView GetCapabilities no accesible desde navegador:',error);
    xmlCache=null;return null;
   }finally{
    checkedAt=clock();clearTimeout(timer);xmlPromise=null;
   }
  })();
  return xmlPromise;
 }
 async function workerTime(name){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),8000);
  try{
   const r=await fetch(workerTimeURL+'?layer='+encodeURIComponent(name),{
    method:'GET',mode:'cors',cache:'no-store',signal:controller.signal
   });
   if(!r.ok)throw Error('Worker HTTP '+r.status);
   const result=await r.json();
   if(!result.ok||result.layer!==name||typeof result.observation_utc!=='string'||
      !ISO.test(result.observation_utc))
    throw Error('Marca TIME devuelta por Worker no válida');
   const ms=Date.parse(result.observation_utc);
   if(!Number.isFinite(ms)||ms>clock()+5*60000)throw Error('TIME futuro');
   return result.observation_utc;
  }finally{clearTimeout(timer);}
 }
 async function refreshLightning(){
  const stamp=++liSeq;
  const label=document.getElementById('li-time');
  const enabled=()=>document.getElementById('show-lightning')?.checked;
  if(!enabled())return;
  if(label)label.textContent='Rayos LI: consultando TIME…';
  let time=null;
  if(manualXML)time=selectLatest(manualXML,'mtg_fd:li_afa');
  else{
   try{time=await workerTime('mtg_fd:li_afa');}
   catch(error){console.warn('LI: Worker TIME no disponible',error);}
   if(!time)time=selectLatest(await capabilities(),'mtg_fd:li_afa');
  }
  if(stamp!==liSeq||!enabled())return;
  if(!time){
   selectedLightningTime=null;
   clearRendering('lightning');
   if(label)label.textContent='Rayos LI: fecha no verificable · capa oculta';
   return;
  }
  selectedLightningTime=time;
  if(label)label.textContent='Rayos LI: cargando imagen de '+time+'…';
  requestWMS('lightning','mtg_fd:li_afa','mtg-lightning',
   Math.min(1,opacity+.10),time);
 }
 function hideLightning(){liSeq++;}
 function loadedLightning(time){
  const label=document.getElementById('li-time');
  if(!label||!time)return;
  const dt=new Date(time);
  if(!Number.isFinite(dt.getTime()))return;
  const local=dt.toLocaleString('es-ES',{
   timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',year:'numeric',
   hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  });
  const min=Math.max(0,Math.floor((clock()-dt.getTime())/60000));
  label.textContent='Rayos LI: '+local+' h (España)'+
   (min>=120?' · ANTIGUA ('+Math.floor(min/60)+' h)':'');
 }
 function failedLightning(){
  const label=document.getElementById('li-time');
  if(label)label.textContent='Rayos LI: no se pudo cargar el fotograma fechado';
 }
 async function refreshLayer(){
  const productId=document.getElementById('product')?.value;
  const product=PRODUCTS[productId];
  const check=++seq;
  if(!product||!document.getElementById('show-product')?.checked){
   setText('Capa oculta');return;
  }
  setText('Consultando fecha de observación…');
  let time=null,source='WMS';
  if(manualXML){
   time=selectLatest(manualXML,product.layer);
   source='XML local';
  }else{
   // Si el Worker aún no está desplegado, intentar WMS 1.3.0 directo.
   try{
    time=await workerTime(product.layer);
    if(time)source='Worker';
   }catch(error){
    console.warn('Consulta de TIME por Cloudflare:',error);
   }
   if(!time){
    const xml=await capabilities();
    time=selectLatest(xml,product.layer);
   }
  }
  if(check!==seq||document.getElementById('product')?.value!==productId||
     !document.getElementById('show-product')?.checked)return;
  if(!time){
   selectedObservationTime=null;
   clearRendering('cloud');
   setText('Fecha no verificable · importa el XML WMS para cargar esta capa');
   document.getElementById('status').textContent=
    'Imagen detenida: no se ha podido confirmar su fecha. Importa el XML de EUMETSAT en «Productos y datos originales».';
   return;
  }
  timeSource=source;
  selectedObservationTime=time;
  setText('Cargando imagen correspondiente a '+time+'…');
  requestWMS('cloud',product.layer,'mtg-cloud',opacity,time);
 }
 function reset(){
  // Al solicitar datos nuevos, no reutilizar la fecha de un XML manual antiguo.
  manualXML=null;xmlCache=null;checkedAt=0;
  if(fileEl)fileEl.value='';
 }
 async function importXML(file){
  if(!file)return;
  if(file.size>5_000_000)throw Error('Archivo demasiado grande (máximo 5 MB)');
  const text=await file.text();
  const parsed=parseCapabilities(text,true);
  manualXML=parsed;xmlCache=null;
  const id=document.getElementById('product')?.value;
  const name=PRODUCTS[id]?.layer;
  if(!selectLatest(parsed,name)){
   manualXML=null;
   throw Error('El XML no incluye una fecha TIME válida para esta capa');
  }
  refreshLayer();
  if(document.getElementById('show-lightning')?.checked)refreshLightning();
 }
 if(fileEl)fileEl.addEventListener('change',e=>{
  importXML(e.target.files?.[0]).catch(error=>{
   setText('Error del XML: '+error.message);
  }).finally(()=>{fileEl.value='';});
 });
 window.MetVlcObservation={
  refreshLayer,refreshLightning,hideLightning,loadedLightning,failedLightning,reset,
  hidden(){seq++;setText('Capa oculta');},
  verifyPending(){seq++;setText('Consultando fecha de observación…');},
  loaded(time){if(time)setText(formatDate(time));},
  unverified(){setText('No se pudo cargar la imagen correspondiente a su fecha');}
 };
 refreshLayer();
})();