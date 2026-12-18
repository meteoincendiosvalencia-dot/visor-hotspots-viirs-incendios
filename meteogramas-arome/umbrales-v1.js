/* MetVlc 6.9.4 · Umbrales METEOROLÓGICOS orientativos, nunca peligro oficial.
   Se comparan horas y variables del MISMO modelo, sin fusionar GFS/ECMWF/ICON-EU/AROME.
   La precipitación se presenta como información, no por falta de lluvia como alerta.
*/
'use strict';

window.MetVlcUmbrales = (() => {
  const PREDETERMINADOS = Object.freeze({
    temp2m: { atencion: 30, marcada: 35 },
    hr2m: { atencion: 30, marcada: 20 },
    viento: { atencion: 25, marcada: 40 },
    rachas: { atencion: 40, marcada: 60 },
    dpv: { atencion: 2, marcada: 3 }
  });
  const LIMITES = Object.freeze({
    temp2m: [0, 60], hr2m: [0, 100], viento: [0, 180],
    rachas: [0, 220], dpv: [0, 12]
  });
  let activo = true;
  const umbrales = Object.fromEntries(
    Object.entries(PREDETERMINADOS).map(([k, v]) => [k, { ...v }])
  );

  function bandas(desde, hasta, etiqueta, color) {
    return { desde, hasta, etiqueta, color };
  }
  function regla(variable, bandasLista = [], lineas = []) {
    return { variable, bandas: bandasLista, lineas };
  }
  function configuracion(grupo) {
    const t = umbrales;
    const amarilla = 'rgba(242,192,60,.13)';
    const naranja = 'rgba(231,138,51,.14)';
    const roja = 'rgba(219,81,69,.15)';
    const reglas = grupo === 'temperatura'
      ? [
          regla('temperature_850hPa', [
            bandas(20, 24, 'T850 · 20–24 °C', amarilla),
            bandas(24, 28, 'T850 · 24–28 °C', naranja),
            bandas(28, 55, 'T850 ≥ 28 °C', roja)
          ]),
          regla('temperature_2m', [
            bandas(t.temp2m.atencion, t.temp2m.marcada,
              'T2m · ≥' + t.temp2m.atencion + ' °C', amarilla),
            bandas(t.temp2m.marcada, 65,
              'T2m · ≥' + t.temp2m.marcada + ' °C', roja)
          ])
        ]
      : grupo === 'humedad'
        ? [regla('relative_humidity_2m', [
          bandas(0, t.hr2m.marcada, 'HR2m < ' + t.hr2m.marcada + ' %', roja),
          bandas(t.hr2m.marcada, t.hr2m.atencion, 'HR2m < ' + t.hr2m.atencion + ' %', amarilla)
        ])]
        : grupo === 'viento'
          ? [
              regla('wind_speed_10m', [
                bandas(t.viento.atencion, t.viento.marcada,
                  'Viento ≥' + t.viento.atencion, amarilla),
                bandas(t.viento.marcada, 220,
                  'Viento ≥' + t.viento.marcada, roja)
              ]),
              regla('wind_gusts_10m', [], [
                { valor: t.rachas.atencion, etiqueta: 'Rachas ≥' + t.rachas.atencion,
                  color: 'rgba(188,108,38,.8)' },
                { valor: t.rachas.marcada, etiqueta: 'Rachas ≥' + t.rachas.marcada,
                  color: 'rgba(185,55,49,.85)' }
              ])
            ]
          : grupo === 'dpv'
            ? [regla('vapour_pressure_deficit', [
              bandas(t.dpv.atencion, t.dpv.marcada,
                'DPV ≥ ' + t.dpv.atencion + ' kPa', amarilla),
              bandas(t.dpv.marcada, 12,
                'DPV ≥ ' + t.dpv.marcada + ' kPa', roja)
            ])]
            : [];
    return { meteoIndicativas: true, reglas, prioridadUnica: grupo === 'temperatura' };
  }

  function valorValido(v) {
    return v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  }

  function ahoraLocal() {
    const partes = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date());
    const p = Object.fromEntries(partes.filter(v => v.type !== 'literal')
      .map(v => [v.type, v.value]));
    return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':00';
  }

  function indicesHorizonte(tiempos, desde, horas = 48) {
    if (!Array.isArray(tiempos)) return [];
    return tiempos.map((t, i) => t >= desde ? i : null)
      .filter(i => i !== null).slice(0, horas);
  }

  // Los tres factores son independientes: calor, sequedad del aire, viento.
  // El DPV AROME se describe aparte para no sumar variables de modelos diferentes.
  function evaluarModelo(serie, tiempos, desde, horas = 48) {
    if (!serie || !Array.isArray(tiempos)) return null;
    const indices = indicesHorizonte(tiempos, desde, horas);
    const eventos = [];
    let evaluables = 0;
    for (const i of indices) {
      const t = serie.temperature_2m?.[i];
      const hr = serie.relative_humidity_2m?.[i];
      const viento = serie.wind_speed_10m?.[i];
      const racha = serie.wind_gusts_10m?.[i];
      if (!valorValido(t) || !valorValido(hr) ||
          (!valorValido(viento) && !valorValido(racha))) continue;
      evaluables += 1;
      const condiciones = [
        Number(t) >= umbrales.temp2m.atencion,
        Number(hr) < umbrales.hr2m.atencion,
        (valorValido(viento) && Number(viento) >= umbrales.viento.atencion) ||
          (valorValido(racha) && Number(racha) >= umbrales.rachas.atencion)
      ];
      const simultaneos = condiciones.filter(Boolean).length;
      if (simultaneos >= 2) {
        eventos.push({ indice: i, hora: tiempos[i], simultaneos, condiciones });
      }
    }
    return { evaluables, eventos, tres: eventos.filter(e => e.simultaneos === 3).length };
  }

  function contarDpv(datos, tiempos, desde) {
    const indices = indicesHorizonte(tiempos, desde, 48);
    const dpv = datos?.dpv || [];
    const validos = indices.map(i => dpv[i]).filter(valorValido).map(Number);
    return {
      total: validos.length,
      atencion: validos.filter(x => x >= umbrales.dpv.atencion).length,
      marcada: validos.filter(x => x >= umbrales.dpv.marcada).length
    };
  }

  function totalLluvia(serie, tiempos, desde) {
    if (!serie) return null;
    const indices = indicesHorizonte(tiempos, desde, 24);
    const validos = indices.map(i => serie.precipitation?.[i])
      .filter(v => valorValido(v) && Number(v) >= 0);
    if (!validos.length) return null;
    return { horas: validos.length, mm: validos.reduce((sum, value) => sum + Number(value), 0) };
  }

  function actualizarLluvia(datos, desde = ahoraLocal()) {
    const nodo = document.getElementById('acumuladosLluvia24h');
    if (!nodo) return;
    const tiempos = datos?.hourly?.time || [];
    const global = estado.modelo === 'ncep_gfs_seamless';
    const comp = estado.comparacion || {};
    const modelos = global
      ? [['GFS', comp.gfs], ['ECMWF', comp.ecmwf], ['ICON-EU', comp.icon]]
      : [[estado.modelo === CONFIG.modeloAromeHd ? 'AROME HD' : 'AROME 2,5 km', comp.arome]];
    const texto = modelos.map(([nombre, serie]) => {
      const acumulado = totalLluvia(serie, tiempos, desde);
      return nombre + ': ' + (acumulado
        ? acumulado.mm.toLocaleString('es-ES', { maximumFractionDigits: 1 }) +
          ' mm (' + acumulado.horas + ' horas con datos)'
        : 'sin datos');
    }).join(' · ');
    nodo.textContent = 'Acumulado previsto en las próximas 24 horas: ' + texto +
      '. La ausencia de lluvia no se clasifica por sí sola como peligro de incendio.';
  }

  function actualizarAvisos(datos, desde = ahoraLocal()) {
    const nodo = document.getElementById('coincidenciasMeteo');
    if (!nodo) return;
    const tiempos = datos?.hourly?.time || [];
    const global = estado.modelo === 'ncep_gfs_seamless';
    const comp = estado.comparacion || {};
    const modelos = global
      ? [['GFS', comp.gfs], ['ECMWF', comp.ecmwf], ['ICON-EU', comp.icon]]
      : [[estado.modelo === CONFIG.modeloAromeHd ? 'AROME HD' : 'AROME 2,5 km', comp.arome]];
    const textos = modelos.map(([nombre, serie]) => {
      const evalua = evaluarModelo(serie, tiempos, desde);
      if (!evalua || evalua.evaluables === 0) return nombre + ': datos insuficientes.';
      if (!evalua.eventos.length) return nombre + ': sin coincidencias de dos factores en 48 h.';
      const primera = evalua.eventos[0].hora.replace('T', ' ');
      return nombre + ': ' + evalua.eventos.length +
        ' h con ≥2 factores (' + evalua.tres + ' h con los 3); primera ' + primera + '.';
    });
    const sequedad = contarDpv(estado.dpvArome, tiempos, desde);
    const textoDpv = sequedad.total
      ? 'DPV AROME: ' + sequedad.atencion + ' h ≥' + umbrales.dpv.atencion +
        ' kPa, de las cuales ' + sequedad.marcada + ' h ≥' +
        umbrales.dpv.marcada + ' kPa.'
      : 'DPV AROME: sin datos válidos.';
    nodo.textContent = 'Próximas 48 h · ' + textos.join(' ') + ' ' + textoDpv +
      ' Tres factores: T2m ≥' + umbrales.temp2m.atencion + ' °C, HR2m <' +
      umbrales.hr2m.atencion + ' %, viento ≥' + umbrales.viento.atencion +
      ' km/h o rachas ≥' + umbrales.rachas.atencion +
      ' km/h. Las coincidencias se calculan por separado para cada modelo.' +
      ' No son avisos oficiales ni una valoración integral del peligro.';
  }

  function refrescar() {
    for (const clave of ['termico', 'humedad', 'viento', 'dpv']) {
      const chart = estado.graficos?.[clave];
      if (!chart) continue;
      const grupo = clave === 'termico' ? 'temperatura' : clave;
      chart.options.plugins.bandasOperativas = configuracion(grupo);
      chart.update('none');
    }
    if (estado.datos) {
      actualizarAvisos(estado.datos);
      actualizarLluvia(estado.datos);
    }
  }

  function iniciar() {
    const interruptor = document.getElementById('mostrarBandasMeteo');
    if (interruptor) {
      interruptor.checked = activo;
      interruptor.addEventListener('change', () => {
        activo = interruptor.checked;
        refrescar();
      });
    }
    const entradas = document.querySelectorAll('[data-umbral-meteo]');
    entradas.forEach(entrada => {
      const grupo = entrada.dataset.umbralMeteo;
      const limite = entrada.dataset.limite;
      if (!umbrales[grupo] || !['atencion', 'marcada'].includes(limite)) return;
      entrada.value = String(umbrales[grupo][limite]);
      entrada.addEventListener('change', () => {
        const numero = Number(entrada.value);
        const [minimo, maximo] = LIMITES[grupo];
        const otro = umbrales[grupo][limite === 'atencion' ? 'marcada' : 'atencion'];
        const coherente = grupo === 'hr2m'
          ? (limite === 'atencion' ? numero > otro : numero < otro)
          : (limite === 'atencion' ? numero < otro : numero > otro);
        if (!entrada.value.trim() || !Number.isFinite(numero) ||
            numero < minimo || numero > maximo || !coherente) {
          entrada.value = String(umbrales[grupo][limite]);
          const error = document.getElementById('estadoUmbralesMeteo');
          if (error) error.textContent = 'Valores no válidos: revisa el orden y el rango de los umbrales.';
          return;
        }
        umbrales[grupo][limite] = numero;
        const error = document.getElementById('estadoUmbralesMeteo');
        if (error) error.textContent = 'Umbrales orientativos actualizados para esta sesión.';
        refrescar();
      });
    });
  }

  function bandasActivas() { return activo; }
  function valores() {
    return Object.fromEntries(Object.entries(umbrales).map(([k, v]) => [k, { ...v }]));
  }
  return Object.freeze({
    configuracion, bandasActivas, valores, iniciar, refrescar,
    actualizarAvisos, actualizarLluvia, evaluarModelo, contarDpv, totalLluvia,
    indicesHorizonte
  });
})();
