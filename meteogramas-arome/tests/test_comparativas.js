/* Test offline de contrato de las consultas y de los gráficos comparativos. */
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync('index.html', 'utf8');
const app = fs.readFileSync('app-v684.js', 'utf8');
const comparador = fs.readFileSync('comparativas-v1.js', 'utf8');
const opts = [...html.matchAll(/<select id="modelo">([\s\S]*?)<\/select>/g)];
assert.equal(opts.length, 1, 'Debe haber un solo selector de modelos');
const valores = [...opts[0][1].matchAll(/<option value="([^"]+)"/g)].map(x => x[1]);
assert.deepEqual(valores, ['ncep_gfs_seamless', 'meteofrance_seamless', 'meteofrance_arome_france_hd']);
assert(html.includes('value="2">48 horas</option>'));
assert(html.includes('id="graficoHumedad"'));
assert(html.includes('id="sinDatosDpv"'));
assert(html.includes('Precipitación comparativa'));
assert(html.includes('DPV calculado hora a hora'));
assert(html.includes('comparativas-v1.js'));
for (const id of ['graficoTermico', 'graficoViento', 'graficoCape', 'graficoCin', 'graficoLi', 'graficoPbl']) {
  assert(html.includes('id="' + id + '"'), 'Se conserva ' + id);
}
assert(app.includes("consultarPerfilArome(lat, lon"), 'Se conserva consulta AROME de inestabilidad');
assert(app.includes("aplicarIndicesInestabilidadArome(datos, perfilAromeInestabilidad)"));
assert(app.includes("const url = new URL(esArome || esHd ? CONFIG.apiPerfilArome : CONFIG.apiForecast)"));
assert(app.includes("parametros.models = esArome ? CONFIG.modeloPerfilArome"));
assert(app.includes("aplicarDpvArome(datos, perfilAromeInestabilidad)"),
  'DPV de los otros modos usa el perfil AROME 2,5 km');
assert(app.includes("aplicarDpvArome(datos, {"),
  'DPV de HD usa T y HR de la previsión HD');
assert(!app.includes("barras('Precipitación mm'"), 'No mantener la precipitación GFS aislada');
assert(app.includes("datos.hourly.vapour_pressure_deficit = calculado.dpv"));
assert(app.includes("datos.daily.vapour_pressure_deficit_max = datos.daily.time.map"));
assert(app.includes("recortarVentanaSerie(etiquetas, h.vapour_pressure_deficit)"));
assert(!app.includes("relleno('DPV kPa', h.vapour_pressure_deficit"), 'No mostrar DPV de los globales');

const tiempos = ['2026-12-05T00:00', '2026-12-05T01:00'];
const nombres = [
  'temperature_2m', 'temperature_850hPa', 'temperature_500hPa',
  'relative_humidity_2m', 'relative_humidity_700hPa', 'wind_speed_10m', 'wind_gusts_10m', 'precipitation'
];
const descModelos = ['ncep_gfs_seamless', 'ecmwf_ifs025', 'dwd_icon_eu'];
const llamadas = [];
let iconDisponible = true;
const grafos = {};
const elementos = {};
const estado = {
  modelo: 'ncep_gfs_seamless',
  comparacion: null,
  datos: {hourly:{time:tiempos,wind_direction_10m:[220,225]}}
};
const context = {
  window: {},
  CONFIG: {apiForecast: 'https://api.open-meteo.com/v1/forecast', zonaHoraria: 'Europe/Madrid',
    modeloAromeHd: 'meteofrance_arome_france_hd'},
  URL, URLSearchParams, AbortController, setTimeout, clearTimeout, console,
  estado,
  document: {getElementById: id => elementos[id] ||= {textContent:'', hidden:true}},
  extraerSerieVariable: (h,variable) => h[variable] ?? null,
  alinearSerie: (base,source,series) => base.map(t => {
    const pos = source.indexOf(t);
    return pos >= 0 ? series[pos] : null;
  }),
  linea: (label,data,borderColor,yAxisID,borderWidth) =>
    ({label,data,borderColor,yAxisID,borderWidth}),
  crearGrafico: (key,canvasId,config) => { grafos[key] = {canvasId,config}; },
  opcionesComunes: () => ({plugins:{legend:{},tooltip:{}},responsive:true}),
  escalaX: () => ({ticks:{}}),
  formatearFechaHora: v => v,
  formatearEtiquetaEje: v => v,
  actualizarTiraDireccionViento: () => {},
  fetch: async url => {
    const target = new URL(String(url));
    const model = target.searchParams.get('models');
    assert(descModelos.includes(model), 'Fuente meteorológica reconocida');
    const esIcon = model === 'dwd_icon_eu';
    assert.equal(target.pathname, esIcon ? '/v1/dwd-icon' : '/v1/forecast');
    assert.equal(target.searchParams.get('forecast_days'), esIcon ? '5' : '7');
    if (esIcon && !iconDisponible) throw new Error('DWD sin datos');
    assert.equal(target.searchParams.get('timezone'),'Europe/Madrid');
    assert.equal(target.searchParams.get('hourly'), nombres.join(','));
    llamadas.push(target.toString());
    const n = model === 'ncep_gfs_seamless' ? 1
      : model === 'ecmwf_ifs025' ? 2 : 3;
    // ICON-EU es más corto: una hora publicada y la segunda queda como null.
    const h = {time: esIcon ? [tiempos[0]]
      : model === 'ecmwf_ifs025' ? [...tiempos].reverse() : tiempos};
    for (const key of nombres) h[key] = esIcon ? [30] : [10*n, 11*n];
    return {ok:true,json:async()=>({hourly:h})};
  }
};
vm.createContext(context);
vm.runInContext(comparador, context, {filename:'comparativas-v1.js'});
const C = context.window.MetVlcComparador;
(async() => {
  const d = await C.consultarGlobales(39.47, -0.37, 7, tiempos);
  assert.equal(llamadas.length,3,'Debe consultar los tres modelos, sin Best Match');
  assert.equal(d.gfs.temperature_2m[0],10);
  assert.equal(d.ecmwf.temperature_2m[0],22, 'ECMWF alineado por fecha y no por posición');
  assert.equal(d.ecmwf.temperature_2m[1],20);
  assert.equal(d.icon.temperature_2m[0],30, 'ICON-EU propio');
  assert.equal(d.icon.temperature_2m[1],null, 'No prolongar ICON-EU con valores globales');
  assert.equal(d.icon.temperature_850hPa[1],null);
  assert.equal(d.errores.length,0);
  estado.comparacion = d;
  C.renderizar(estado.datos);
  assert.equal(grafos.termico.config.data.datasets.length,9,'3 alturas x 3 modelos');
  assert.equal(grafos.humedad.config.data.datasets.length,6,'2 alturas x 3 modelos');
  assert.equal(grafos.viento.config.data.datasets.length,6,'2 variables x 3 modelos');
  assert.equal(grafos.precipitacion.config.data.datasets.length,3,'3 barras para comparar lluvia');
  assert.deepEqual(Array.from(grafos.precipitacion.config.data.datasets, ds=>ds.label),[
    'Precipitación · GFS','Precipitación · ECMWF','Precipitación · ICON-EU'
  ]);
  assert.equal(grafos.precipitacion.config.data.datasets[0].data[0],10);
  assert.equal(grafos.precipitacion.config.data.datasets[1].data[0],22);
  assert.equal(grafos.precipitacion.config.data.datasets[2].data[0],30);
  assert.equal(grafos.precipitacion.config.data.datasets[2].data[1],null);
  assert.equal(grafos.termico.config.data.datasets.filter(ds=>!ds.hidden).length,3,
    'T850 GFS, ECMWF e ICON-EU visibles por defecto');
  // Las bandas se interpretan únicamente sobre la temperatura de 850 hPa.
  const bandas850 = grafos.termico.config.options.plugins.bandasOperativas;
  assert.equal(bandas850.soloSiVariable, 'temperature_850hPa');
  assert.deepEqual(Array.from(bandas850.bandas, banda => [banda.desde, banda.hasta]),
    [[20,24],[24,28],[28,55]]);
  assert.equal(grafos.humedad.config.options.plugins.bandasOperativas, undefined);
  assert(grafos.termico.config.data.datasets.filter(ds=>!ds.hidden)
    .every(ds=>ds.metvlcVariable==='temperature_850hPa'));
  assert(elementos.notaMasa850.textContent.includes('GFS máx.'));
  assert(elementos.notaMasa850.textContent.includes('ECMWF máx.'));
  assert(elementos.notaMasa850.textContent.includes('ICON-EU máx.'));
  assert(elementos.notaMasa850.textContent.includes('no confirman su origen sahariano'));
  assert(grafos.termico.config.data.datasets.filter(ds=>!ds.hidden)
    .every(ds=>ds.label.startsWith('850 hPa')));
  assert.equal(grafos.humedad.config.data.datasets.filter(ds=>!ds.hidden).length,3,
    'HR2m GFS, ECMWF e ICON-EU visibles por defecto');
  assert(grafos.humedad.config.data.datasets.filter(ds=>!ds.hidden)
    .every(ds=>ds.label.startsWith('Superficie (2 m)')));
  assert.equal(grafos.viento.config.data.datasets.filter(ds=>ds.hidden).length,0);
  assert(grafos.termico.config.data.datasets.some(ds=>ds.label==='500 hPa · ECMWF'&&ds.borderDash.length));
  assert(grafos.termico.config.data.datasets.some(ds=>
    ds.label==='850 hPa · ICON-EU' &&
    JSON.stringify(Array.from(ds.borderDash))==='[2,4]'));
  assert(elementos.estadoComparacion.textContent.includes('ICON-EU'));
  assert(elementos.estadoComparacion.textContent.includes('5 días'));
  assert(elementos.notaHumedad700.textContent.includes('ICON-EU'));
  assert.equal(grafos.termico.config.data.datasets.find(ds=>ds.label==='850 hPa · ICON-EU').data[1],
    null);
  assert(grafos.viento.config.data.datasets.some(ds=>ds.label==='Rachas 10 m · GFS'&&!ds.borderDash.length));
  assert(!Object.hasOwn(grafos,'cape'),'La inestabilidad no se reconstruye');
  assert(elementos.estadoComparacion.textContent.includes('GFS'));
  assert(elementos.estadoComparacion.textContent.includes('ECMWF'));

  // La fuente de 850 hPa del gráfico AROME debe ser el perfil AROME, nunca el apoyo GFS.
  estado.modelo='meteofrance_seamless';
  const base = {hourly:{
    time:tiempos,temperature_2m:[19,18],temperature_850hPa:[99,99],
    relative_humidity_2m:[71,72],precipitation:[0.5,2],wind_speed_10m:[14,13],
    wind_gusts_10m:[25,27],wind_direction_10m:[220,225]
  }};
  const perfil = {hourly:{
    time:tiempos,temperature_850hPa:[-1,-2],temperature_500hPa:[-20,-21],
    relative_humidity_700hPa:[55,60]
  }};
  estado.comparacion=C.prepararArome(base,perfil);
  C.renderizar(base);
  assert.equal(grafos.termico.config.data.datasets.length,3,'AROME: una curva por nivel');
  assert.equal(grafos.termico.config.data.datasets[1].data[0],-1,'No usa T850 del apoyo GFS');
  assert.equal(grafos.humedad.config.data.datasets.length,2);
  assert.equal(grafos.viento.config.data.datasets.length,2);
  assert.equal(grafos.precipitacion.config.data.datasets.length,1, 'AROME una sola precipitación');
  assert.equal(grafos.termico.config.data.datasets.filter(ds=>!ds.hidden).length,1,
    'AROME: 850 hPa visible por defecto');
  assert(elementos.notaMasa850.textContent.includes('AROME 2,5 km máx.'));
  assert(!elementos.notaMasa850.textContent.includes('ECMWF máx.'));
  assert(!elementos.notaMasa850.textContent.includes('ICON-EU máx.'));
  assert.equal(grafos.humedad.config.data.datasets.filter(ds=>!ds.hidden).length,1,
    'AROME: HR 2 m visible por defecto');
  assert(!grafos.termico.config.data.datasets.some(ds=>ds.borderDash.length),'AROME sin rayas ECMWF');

  // AROME HD: T2m/HR/viento/lluvia HD, alturas explícitas de 2,5 km.
  estado.modelo='meteofrance_arome_france_hd';
  const hd = {hourly:{
    time:tiempos,temperature_2m:[32,30],temperature_850hPa:[88,88],
    relative_humidity_2m:[21,31],precipitation:[0.9,1.4],
    wind_speed_10m:[24,36],wind_gusts_10m:[54,65],
    wind_direction_10m:[170,180]
  }};
  estado.comparacion = C.prepararArome(hd, perfil);
  C.renderizar(hd);
  assert.equal(grafos.termico.config.data.datasets.length,3, 'T2m HD y T850/T500 2,5');
  assert.equal(grafos.termico.config.data.datasets[0].label,'2 m · AROME HD 1,3 km');
  assert.equal(grafos.termico.config.data.datasets[0].data[0],32);
  assert.equal(grafos.termico.config.data.datasets[1].label,'850 hPa · AROME 2,5 km');
  assert.equal(grafos.termico.config.data.datasets[1].data[0],-1);
  assert.equal(grafos.termico.config.data.datasets[2].label,'500 hPa · AROME 2,5 km');
  assert.equal(grafos.termico.config.data.datasets.filter(ds=>!ds.hidden).length,1);
  assert(!grafos.termico.config.data.datasets[0].hidden, 'T2m HD por defecto');
  assert(grafos.termico.config.data.datasets[1].hidden, 'T850 activable en leyenda');
  assert.equal(grafos.humedad.config.data.datasets.length,2, 'HR2m HD y HR700 2,5');
  assert.equal(grafos.humedad.config.data.datasets[0].label,'Superficie (2 m) · AROME HD 1,3 km');
  assert.equal(grafos.humedad.config.data.datasets[1].label,'700 hPa · AROME 2,5 km');
  assert.equal(grafos.precipitacion.config.data.datasets[0].label,'Precipitación · AROME HD 1,3 km');
  assert.equal(grafos.precipitacion.config.data.datasets[0].data[0],0.9);
  assert(elementos.estadoComparacion.textContent.includes('Modo híbrido declarado'));
  assert(elementos.estadoComparacion.textContent.includes('PBL estimada'));
  assert(elementos.notaMasa850.textContent.includes('AROME 2,5 km máx.'));
  assert(elementos.notaHumedad700.textContent.includes('AROME 2,5 km'));
  assert(elementos.notaDireccionModelo.textContent.includes('AROME HD'));
  estado.modelo='meteofrance_seamless';

  // DPV calculado de T/HR de AROME, sin convertir null a cero ni GFS a AROME.
  const formula = (t, rh) =>
    0.6108 * Math.exp(17.27 * t / (t + 237.3)) * (1 - rh / 100);
  const aromeDpv = C.calcularDpvArome({
    hourly: {
      time: tiempos, temperature_2m:[30,20],
      relative_humidity_2m:[30,100]
    }
  }, [...tiempos,'2026-12-05T02:00']);
  assert(Math.abs(aromeDpv.dpv[0] - formula(30,30)) < 1e-8);
  assert.equal(aromeDpv.dpv[1],0, 'HR 100% significa DPV 0');
  assert.equal(aromeDpv.dpv[2],null, 'Fuera del horizonte AROME = sin datos');
  const sinTemp = C.calcularDpvArome({
    hourly:{time:tiempos,temperature_2m:[null,25],relative_humidity_2m:[55,null]}
  },tiempos);
  assert.equal(sinTemp.dpv[0],null);
  assert.equal(sinTemp.dpv[1],null);
  const noPerfil = C.calcularDpvArome(null, tiempos);
  assert.deepEqual(Array.from(noPerfil.dpv), [null,null], 'Sin perfil AROME, no usar GFS');
  // Si ICON falla, deben mantenerse intactas las curvas y los valores GFS/ECMWF.
  iconDisponible = false;
  const degradado = await C.consultarGlobales(39.47, -0.37, 7, tiempos);
  assert(degradado.gfs && degradado.ecmwf);
  assert.equal(degradado.icon, null);
  assert(degradado.errores.some(x=>x.startsWith('ICON-EU:')));

  console.log('OK: 3 opciones; GFS/ECMWF/ICON-EU, AROME 2,5 y HD independientes; perfiles y DPV correctos');
})().catch(err=>{console.error(err);process.exitCode=1;});
