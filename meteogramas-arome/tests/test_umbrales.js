/* Pruebas independientes de los umbrales meteorológicos y sus coincidencias. */
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync('index.html','utf8');
const app = fs.readFileSync('app-v684.js','utf8');
const comparador = fs.readFileSync('comparativas-v1.js','utf8');
for(const id of ['mostrarBandasMeteo','coincidenciasMeteo','acumuladosLluvia24h','estadoUmbralesMeteo']) {
  assert(html.includes('id="' + id + '"'), 'Falta ' + id);
}
assert(html.indexOf('comparativas-v1.js') < html.indexOf('umbrales-v1.js'));
assert(app.includes("window.MetVlcUmbrales?.iniciar()"));
assert(app.includes("window.MetVlcUmbrales?.configuracion('dpv')"));
assert(app.includes("metvlcVariable: 'vapour_pressure_deficit'"));
assert(app.includes("opciones.meteoIndicativas"));
assert(app.includes("opciones.prioridadUnica"));
assert(app.includes("chart.isDatasetVisible(i)"));
assert(!app.includes("const VERSION_METVLC = '6.9.2'"));

const elementos = {};
const cambios = {};
const inputs = [];
const grupos = ['temp2m','hr2m','viento','rachas','dpv'];
const valores = [[30,35],[30,20],[25,40],[40,60],[2,3]];
for (let i=0;i<grupos.length;i++) {
  for(const [j, limite] of ['atencion','marcada'].entries()) {
    inputs.push({
      dataset:{umbralMeteo:grupos[i],limite},
      value:String(valores[i][j]),
      handlers:{},
      addEventListener(tipo,fn){this.handlers[tipo]=fn;}
    });
  }
}
const check={checked:true,handlers:{},addEventListener(tipo,fn){this.handlers[tipo]=fn;}};
const times=[
  '2026-12-06T09:00','2026-12-06T10:00','2026-12-06T11:00','2026-12-06T12:00'
];
const gfs={
  temperature_2m:[36,32,28,25],
  relative_humidity_2m:[15,27,65,75],
  wind_speed_10m:[45,10,15,12],
  wind_gusts_10m:[68,22,25,20],
  precipitation:[0.5,0.2,0,1.3]
};
const ecmwf={
  temperature_2m:[22,24,24,21],
  relative_humidity_2m:[76,70,71,75],
  wind_speed_10m:[44,26,10,12],
  wind_gusts_10m:[65,25,20,20],
  precipitation:[1,2,0,0]
};
const icon={
  temperature_2m:[31,27,25,24],
  relative_humidity_2m:[19,45,65,75],
  wind_speed_10m:[30,17,12,10],
  wind_gusts_10m:[44,26,22,18],
  precipitation:[0.2,0.3,null,null]
};
const updates=[];
const estado={
  modelo:'ncep_gfs_seamless',
  comparacion:{gfs,ecmwf,icon},
  datos:{hourly:{time:times}},
  dpvArome:{dpv:[3.5,2.4,null,null]},
  graficos:{
    termico:{options:{plugins:{}},update:modo=>updates.push('termico:'+modo)},
    humedad:{options:{plugins:{}},update:modo=>updates.push('humedad:'+modo)},
    viento:{options:{plugins:{}},update:modo=>updates.push('viento:'+modo)},
    dpv:{options:{plugins:{}},update:modo=>updates.push('dpv:'+modo)}
  }
};
const context={
  window:{},estado,Intl,Date,Number,Object,Math,console,
  document:{
    getElementById: id=>id==='mostrarBandasMeteo'?check:(elementos[id] ||= {textContent:''}),
    querySelectorAll: selector => selector === '[data-umbral-meteo]'? inputs: []
  }
};
vm.createContext(context);
vm.runInContext(fs.readFileSync('umbrales-v1.js','utf8'),context);
const U=context.window.MetVlcUmbrales;
const conf=U.configuracion('temperatura');
assert.equal(conf.prioridadUnica,true);
assert.equal(conf.reglas[0].variable,'temperature_850hPa');
assert.equal(conf.reglas[1].variable,'temperature_2m');
assert.deepEqual(Array.from(conf.reglas[0].bandas,x=>x.desde),[20,24,28]);
assert.equal(U.configuracion('humedad').reglas[0].bandas[0].hasta,20);
assert.equal(U.configuracion('viento').reglas[1].lineas[1].valor,60);
assert.equal(U.configuracion('dpv').reglas[0].bandas[1].desde,3);
for(const c of ['humedad','viento','dpv']){
  assert(U.configuracion(c).meteoIndicativas);
}
// El calor, la HR y el viento del mismo modelo coinciden en la primera hora.
// Jamás combinar el viento ECMWF con la HR GFS para formar avisos.
const g=U.evaluarModelo(gfs,times,'2026-12-06T00:00');
const e=U.evaluarModelo(ecmwf,times,'2026-12-06T00:00');
const ic=U.evaluarModelo(icon,times,'2026-12-06T00:00');
assert.equal(g.eventos.length,2);
assert.equal(g.tres,1);
assert.equal(e.eventos.length,0);
assert.equal(ic.eventos.length,1);
assert.equal(ic.tres,1);
const incompleto={
  temperature_2m:[null,40,40,40],
  relative_humidity_2m:[10,null,20,20],
  wind_speed_10m:[60,60,null,0],
  wind_gusts_10m:[70,70,null,0]
};
const inc=U.evaluarModelo(incompleto,times,'2026-12-06T00:00');
assert.equal(inc.evaluables,1); // índice 2: T + HR, pero viento y rachas ausentes -> no eval.
assert.equal(inc.eventos.length,1); // índice 3: calor y baja HR
const datosDpv=U.contarDpv(estado.dpvArome,times,'2026-12-06T00:00');
assert.equal(datosDpv.total,2);
assert.equal(datosDpv.atencion,2);
assert.equal(datosDpv.marcada,1);
const lluviaGfs=U.totalLluvia(gfs,times,'2026-12-06T00:00');
assert.equal(lluviaGfs.mm,2);
const lluviaNula=U.totalLluvia({precipitation:[null,null,null,null]},times,'2026-12-06T00:00');
assert.equal(lluviaNula,null);
U.actualizarAvisos(estado.datos,'2026-12-06T00:00');
assert(elementos.coincidenciasMeteo.textContent.includes('GFS: 2 h con ≥2 factores'));
assert(elementos.coincidenciasMeteo.textContent.includes('ECMWF: sin coincidencias'));
assert(elementos.coincidenciasMeteo.textContent.includes('ICON-EU: 1 h con ≥2 factores'));
assert(elementos.coincidenciasMeteo.textContent.includes('DPV AROME: 2 h'));
assert(elementos.coincidenciasMeteo.textContent.includes('No son avisos oficiales'));
U.actualizarLluvia(estado.datos,'2026-12-06T00:00');
assert(elementos.acumuladosLluvia24h.textContent.includes('GFS: 2 mm'));
assert(elementos.acumuladosLluvia24h.textContent.includes('ECMWF: 3 mm'));
assert(elementos.acumuladosLluvia24h.textContent.includes('ICON-EU: 0,5 mm'));
assert(!elementos.coincidenciasMeteo.textContent.includes('ICON Global'));
U.iniciar();
assert.equal(U.bandasActivas(),true);
check.checked=false;
check.handlers.change();
assert.equal(U.bandasActivas(),false);
assert.deepEqual(updates,['termico:none','humedad:none','viento:none','dpv:none']);
assert.equal(estado.graficos.dpv.options.plugins.bandasOperativas.reglas[0].variable,
  'vapour_pressure_deficit');
check.checked=true;
check.handlers.change();
assert.equal(U.bandasActivas(),true);
const cambiando=inputs.find(x=>x.dataset.umbralMeteo==='dpv'&&x.dataset.limite==='atencion');
cambiando.value='2.5';
cambiando.handlers.change();
assert.equal(U.valores().dpv.atencion,2.5);
assert.equal(U.configuracion('dpv').reglas[0].bandas[0].desde,2.5);
const invalido=inputs.find(x=>x.dataset.umbralMeteo==='hr2m'&&x.dataset.limite==='marcada');
invalido.value='40'; // superior a atención 30, no permitido.
invalido.handlers.change();
assert.equal(U.valores().hr2m.marcada,20);
assert.equal(invalido.value,'20');
console.log('OK: franjas, configuración, alertas por modelo, DPV AROME, lluvia 24h y control global.');
