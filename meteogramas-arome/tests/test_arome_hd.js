/* Contrato de integración: AROME HD 1,3 km como tercer modelo independiente. */
'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');

const app=fs.readFileSync('app-v684.js','utf8');
const html=fs.readFileSync('index.html','utf8');
const comparador=fs.readFileSync('comparativas-v1.js','utf8');
const ids=[...html.matchAll(/<select id="modelo">([\s\S]*?)<\/select>/g)];
assert.equal(ids.length,1);
const seleccion=[...ids[0][1].matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]);
assert.deepEqual(seleccion,[
  'ncep_gfs_seamless','meteofrance_seamless','meteofrance_arome_france_hd'
]);
assert(html.includes('AROME HD · 1,3 km (48 h)'));
assert(html.includes('malla API ~1,5 km'));
assert(html.includes('DPV calculado hora a hora'));
assert(html.includes('app-v684.js?v=6.9.7'));
assert(html.includes('comparativas-v1.js?v=1.7.0'));
assert(html.includes('umbrales-v1.js?v=1.2.0'));
const required=[
  'const esHd = modelo.id === CONFIG.modeloAromeHd',
  "const url = new URL(esArome || esHd ? CONFIG.apiPerfilArome : CONFIG.apiForecast)",
  "// AROME HD publica CAPE nativo; no necesita un perfil 2,5 km.",
  "if (esHd) daily.splice(daily.indexOf('cape_max'), 1)",
  "aplicarComplementoVerticalArome25(datos, perfilAromeInestabilidad)",
  "modelo.id === CONFIG.modeloAromeHd",
  "applyIndicesInestabilidadArome", // handled separately below
];
for(const token of required.filter(t=>t!=='applyIndicesInestabilidadArome')){
  assert(app.includes(token),'Missing required HD logic: '+token);
}
assert(app.includes("aplicarIndicesInestabilidadArome("));
assert(app.includes("aplicarIndicesInestabilidadHd(datos)"));
assert(app.includes("No se sustituye por AROME 2,5 km ni ARPEGE."));
assert(!app.includes("const serie850 = window.MetVlcComparador.serieAlineada("));

const configSrc=app.slice(app.indexOf('const CONFIG ='),app.indexOf('\nconst COLORES ='));
const urlSrc=app.slice(app.indexOf('function construirUrlForecast('),
  app.indexOf('\nasync function consultarVariablesAvanzadas('));
const profileSrc=app.slice(app.indexOf('function obtenerConfiguracionPerfil('),
  app.indexOf('\nfunction obtenerMetaPerfil('));
assert(configSrc.includes('meteofrance_arome_france_hd'));
assert(urlSrc.startsWith('function construirUrlForecast'));
assert(profileSrc.startsWith('function obtenerConfiguracionPerfil'));
const sandbox={URL,URLSearchParams,console};vm.createContext(sandbox);
vm.runInContext(configSrc+'\n'+urlSrc+'\n'+profileSrc,sandbox);
const hdUrl=vm.runInContext(
  "construirUrlForecast(39.4699,-0.3763,2,CONFIG.modelos.meteofrance_arome_france_hd).toString()",
  sandbox);
const u=new URL(hdUrl);
assert.equal(u.pathname,'/v1/meteofrance');
assert.equal(u.searchParams.get('models'),'meteofrance_arome_france_hd');
assert.equal(u.searchParams.get('forecast_days'),'2');
assert.equal(u.searchParams.get('timezone'),'Europe/Madrid');
assert(u.searchParams.get('hourly').split(',').includes('cape'), 'CAPE HD nativo en la API');
assert(!u.searchParams.get('daily').split(',').includes('cape_max'));
for(const k of ['temperature_2m','relative_humidity_2m','dew_point_2m',
  'vapour_pressure_deficit','wind_speed_10m','wind_gusts_10m','precipitation']){
  assert(u.searchParams.get('hourly').split(',').includes(k), k);
}
const lowUrl=new URL(vm.runInContext(
  "construirUrlForecast(39.4699,-0.3763,2,CONFIG.modelos.meteofrance_seamless).toString()",
  sandbox));
assert.equal(lowUrl.searchParams.get('models'),'meteofrance_arome_france0025');
assert(lowUrl.searchParams.get('hourly').split(',').includes('cape'));
assert(lowUrl.searchParams.get('daily').split(',').includes('cape_max'));
const hdProfile=vm.runInContext(
  "obtenerConfiguracionPerfil(CONFIG.modelos.meteofrance_arome_france_hd)",sandbox);
assert.equal(hdProfile.id,'arome');
assert.equal(hdProfile.maxDias,2);
assert(hdProfile.nombre.includes('2,5 km (apoyo vertical)'));
assert(hdProfile.motivo.includes('no es perfil HD'));
const lowProfile=vm.runInContext(
  "obtenerConfiguracionPerfil(CONFIG.modelos.meteofrance_seamless)",sandbox);
assert.equal(lowProfile.id,'arome');
assert.equal(lowProfile.maxDias,2);
assert(app.includes("aplicarDpvArome(datos, {\n        hourly: {\n          time: datos.hourly.time,"));
assert(app.includes("temperature_2m: datos.hourly.temperature_2m"));
assert(app.includes("relative_humidity_2m: datos.hourly.relative_humidity_2m"));
assert(app.includes("aplicarDpvArome(datos, perfilAromeInestabilidad);"));

// CAPE conserva solo los valores HD nativos; CIN/LI siempre quedan sin
// datos, incluso si un objeto de prueba intentara inyectar valores de otros modelos.
const startHd=app.indexOf('function aplicarIndicesInestabilidadHd(');
const endHd=app.indexOf('\nfunction aplicarDpvArome(',startHd);
assert(startHd>0 && endHd>startHd);
const hdContext={
  estado:{fuentesVariables:{}},
  serieTieneDatos: serie=>serie.some(v=>v!=null && Number.isFinite(v)),
  recalcularCapeDiarioArome: datos => {
    datos._recalculado=true;
    datos.daily.cape_max=datos.daily.time.map(dia=>{
      const good=datos.hourly.time.map((t,i)=>t.slice(0,10)===dia?datos.hourly.cape[i]:null)
        .filter(x=>x!=null);
      return good.length ? Math.max(...good):null;
    });
  },
  Number,Array,Object
};
vm.createContext(hdContext);
vm.runInContext(app.slice(startHd,endHd),hdContext);
const hdData={
  hourly:{time:['2026-12-05T00:00','2026-12-05T01:00','2026-12-05T02:00'],
    cape:[150, null, 0],
    convective_inhibition:[-95,-80,-70], lifted_index:[-6,-6,-6]},
  daily:{time:['2026-12-05'],cape_max:[999]}
};
vm.runInContext('aplicarIndicesInestabilidadHd',hdContext)(hdData);
assert.deepEqual(Array.from(hdData.hourly.cape),[150,null,0]);
assert.deepEqual(Array.from(hdData.hourly.cape_native_arome),[150,null,0]);
assert.deepEqual(Array.from(hdData.hourly.convective_inhibition),[null,null,null]);
assert.deepEqual(Array.from(hdData.hourly.lifted_index),[null,null,null]);
assert.deepEqual(hdData.daily.cape_max,[150]);
assert.equal(hdContext.estado.fuentesVariables.cape,'AROME HD 0,01° · CAPE nativo');
assert(hdContext.estado.fuentesVariables.convective_inhibition.includes('sin perfil isobárico'));
assert(hdContext.estado.fuentesVariables.lifted_index.includes('sin perfil isobárico'));
assert(app.includes("consultarPerfilSegunModelo(lat, lon, dias, modelo)"));
assert(app.includes("esAromeHd ? Promise.resolve({}) : consultarApoyoGfs"));

console.log('OK: AROME HD 48h y CAPE nativos; perfil/CIN/LI 2,5 km, PBL Richardson estimada identificada.');
