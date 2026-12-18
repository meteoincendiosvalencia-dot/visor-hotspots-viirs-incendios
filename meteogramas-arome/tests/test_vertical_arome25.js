/* Test funcional: variables verticales AROME 2,5 en modo HD, CAPE HD intacto. */
'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');

const app=fs.readFileSync('app-v684.js','utf8');
const inicio=app.indexOf('function aplicarComplementoVerticalArome25(');
const fin=app.indexOf('\nfunction aplicarDpvArome(',inicio);
assert(inicio>0&&fin>inicio);
const tiempos=['2026-12-06T00:00','2026-12-06T01:00','2026-12-06T02:00'];
const ctx={
  estado:{fuentesVariables:{}},Number,Array,Object,Map,Math,
  CONFIG:{nivelesPerfilArome:[1000,950]},
  TERMO:{kappa:287.05/1004},
  numeroSeguro:v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))
    ?null:Number(v),
  serieTieneDatos:a=>Array.isArray(a)&&a.some(v=>v!==null&&v!==undefined&&Number.isFinite(v)),
  alinearSerie:(base,src,values)=>base.map(t=>{
    const i=src.indexOf(t);return i<0?null:(values[i]??null);
  }),
  extraerNivelesPerfilConElevacion:()=>Array.from({length:6},()=>({})),
  calcularDiagnosticoTermodinamico:()=>({cin:-55,perfil:[{}]}),
  interpolarLogPresion:(p,perfil,k)=>k==='temperatura'?15:21,
  calcularPuntoRocio:(t,rh)=>t-10,
  razonMezclaDesdeRocio:()=>.006,
  temperaturaVirtual:(tk,w)=>tk*(1+.61*w)
};
vm.createContext(ctx);
vm.runInContext(app.slice(inicio,fin),ctx);
const estimar=vm.runInContext('estimarPblRichardsonArome25',ctx);
const perfilPbl={hourly:{
  time:[tiempos[0]],temperature_2m:[20],relative_humidity_2m:[50],
  surface_pressure:[1010],wind_speed_10m:[20],wind_direction_10m:[270],
  temperature_1000hPa:[19],dew_point_1000hPa:[9],
  geopotential_height_1000hPa:[100],wind_speed_1000hPa:[30],
  wind_direction_1000hPa:[270],
  temperature_950hPa:[19],dew_point_950hPa:[9],
  geopotential_height_950hPa:[500],wind_speed_950hPa:[30],
  wind_direction_950hPa:[270]
}};
const altura=estimar(perfilPbl,0,0);
assert(Number.isInteger(altura)&&altura>=40&&altura<=3500,
  'PBL estimada cuando hay geopotenciales, HR, temperatura y viento');
const sinGeopotencial=structuredClone(perfilPbl);
delete sinGeopotencial.hourly.geopotential_height_1000hPa;
delete sinGeopotencial.hourly.geopotential_height_950hPa;
assert.equal(estimar(sinGeopotencial,0,0),null,'No estimar PBL sin altura nativa');
// Para probar el complemento por horas, sustituimos únicamente el estimador aislado.
vm.runInContext('estimarPblRichardsonArome25 = (_p,indice) => indice === 0 ? 320 : null',ctx);
const datos={hourly:{
  time:tiempos,temperature_2m:[30,31,32],relative_humidity_2m:[30,35,38],
  cape:[100,null,500],cape_native_arome:[100,null,500],
  temperature_850hPa:[99,99,99],convective_inhibition:[999,999,999],
  boundary_layer_height:[999,999,999]
},elevation:200};
const perfil={elevation:120,hourly:{
  time:[tiempos[0],tiempos[2]],temperature_850hPa:[-1,-3],
  temperature_500hPa:[-17,-19],relative_humidity_700hPa:[61,63]
}};
const aplicar=vm.runInContext('aplicarComplementoVerticalArome25',ctx);
aplicar(datos,perfil);
assert.deepEqual(Array.from(datos.hourly.cape),[100,null,500],'CAPE HD intacto');
assert.deepEqual(Array.from(datos.hourly.cape_native_arome),[100,null,500]);
assert.deepEqual(Array.from(datos.hourly.temperature_850hPa),[-1,null,-3]);
assert.deepEqual(Array.from(datos.hourly.temperature_500hPa),[-17,null,-19]);
assert.deepEqual(Array.from(datos.hourly.relative_humidity_700hPa),[61,null,63]);
assert.deepEqual(Array.from(datos.hourly.convective_inhibition),[-55,null,-55]);
assert.deepEqual(Array.from(datos.hourly.lifted_index),[-6,null,-6]);
assert.deepEqual(Array.from(datos.hourly.boundary_layer_height),[320,null,null]);
assert(ctx.estado.fuentesVariables.boundary_layer_height.includes('PBL estimada'));
assert(ctx.estado.fuentesVariables.temperature_850hPa.includes('AROME 2,5 km'));
// Si falla AROME 2,5, jamás completar desde GFS ni reutilizar datos anteriores.
aplicar(datos,null);
assert.deepEqual(Array.from(datos.hourly.temperature_850hPa),[null,null,null]);
assert.deepEqual(Array.from(datos.hourly.convective_inhibition),[null,null,null]);
assert.deepEqual(Array.from(datos.hourly.boundary_layer_height),[null,null,null]);
assert.deepEqual(Array.from(datos.hourly.cape),[100,null,500]);
console.log('OK: altura PBL orientativa solo con perfil, alineación por hora, CIN/LI 2,5 y CAPE HD intacto.');
