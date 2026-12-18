/* MetVlc 6.9.7 · HD nativo en superficie/CAPE, vertical 2,5 km identificado.
 * La inestabilidad (CAPE nativo AROME, CIN/LI perfil AROME, PBL) sigue
 * gestionada por app-v684.js y NO se altera aquí.
 */
'use strict';

window.MetVlcComparador = (() => {
  const VARIABLES = [
    'temperature_2m', 'temperature_850hPa', 'temperature_500hPa',
    'relative_humidity_2m', 'relative_humidity_700hPa',
    'wind_speed_10m', 'wind_gusts_10m', 'precipitation'
  ];
  // Franjas térmicas descriptivas, NO umbrales oficiales para diagnosticar Sahara.
  const UMBRALES_850 = Object.freeze([20, 24, 28]);
  const COLORES_SERIES = Object.freeze({
    temperature_2m: '#de4c38',
    temperature_850hPa: '#904bbb',
    temperature_500hPa: '#247bb0',
    relative_humidity_2m: '#16845f',
    relative_humidity_700hPa: '#1789b0',
    wind_speed_10m: '#2373b5',
    wind_gusts_10m: '#c34a31',
    precipitation: '#2784cf'
  });

  function datosValidos(serie) {
    return Array.isArray(serie) && serie.some(v =>
      v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)));
  }

  function serieAlineada(hourly, variable, tiemposBase) {
    if (!Array.isArray(hourly?.time)) return Array(tiemposBase.length).fill(null);
    const serie = extraerSerieVariable(hourly, variable);
    if (!Array.isArray(serie) || !Array.isArray(hourly.time)) {
      return Array(tiemposBase.length).fill(null);
    }
    const comparables = alinearSerie(tiemposBase, hourly.time, serie);
    return comparables.map(v => v === null || v === undefined || v === '' ||
      !Number.isFinite(Number(v)) ? null : Number(v));
  }

  async function solicitarGlobal(lat, lon, dias, modeloId, tiemposBase) {
    // ICON-EU: producto regional del DWD, datos propios hasta 5 días.
    // No utilizar ICON Global o ICON Seamless para completar el horizonte.
    const esIcon = modeloId === 'dwd_icon_eu';
    const url = new URL(esIcon
      ? 'https://api.open-meteo.com/v1/dwd-icon'
      : CONFIG.apiForecast);
    url.search = new URLSearchParams({
      latitude: lat.toFixed(5),
      longitude: lon.toFixed(5),
      hourly: VARIABLES.join(','),
      forecast_days: String(esIcon ? Math.min(dias, 5) : dias),
      timezone: CONFIG.zonaHoraria,
      wind_speed_unit: 'kmh',
      models: modeloId
    });
    const abortador = new AbortController();
    const timeout = setTimeout(() => abortador.abort(), 20000);
    try {
      const respuesta = await fetch(url, { signal: abortador.signal });
      if (!respuesta.ok) {
        let detalle = '';
        try { detalle = (await respuesta.json()).reason || ''; } catch { /* sin detalle */ }
        throw new Error(detalle || 'HTTP ' + respuesta.status);
      }
      const raw = await respuesta.json();
      if (!Array.isArray(raw?.hourly?.time) || !raw.hourly.time.length) {
        throw new Error('El modelo no devolvió horas');
      }
      const series = {};
      for (const variable of VARIABLES) {
        series[variable] = serieAlineada(raw.hourly, variable, tiemposBase);
      }
      if (!datosValidos(series.temperature_2m)) {
        throw new Error('No hay temperatura de 2 m válida');
      }
      return series;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function consultarGlobales(lat, lon, dias, tiemposBase) {
    // Las tres fuentes son independientes y se alinean por fecha/hora local.
    // Errores de ICON no invalidan GFS ni ECMWF, ni al contrario.
    const fuentes = [
      ['GFS', 'gfs', 'ncep_gfs_seamless'],
      ['ECMWF', 'ecmwf', 'ecmwf_ifs025'],
      ['ICON-EU', 'icon', 'dwd_icon_eu']
    ];
    const respuestas = await Promise.allSettled(fuentes.map(([, , modelo]) =>
      solicitarGlobal(lat, lon, dias, modelo, tiemposBase)));
    const resultado = { gfs: null, ecmwf: null, icon: null, errores: [] };
    respuestas.forEach((respuesta, indice) => {
      const [nombre, clave] = fuentes[indice];
      if (respuesta.status === 'fulfilled') {
        resultado[clave] = respuesta.value;
      } else {
        const detalle = respuesta.reason?.message || 'sin respuesta';
        resultado.errores.push(nombre + ': ' + detalle);
        console.warn('Comparativa', nombre, respuesta.reason);
      }
    });
    return resultado;
  }

  function desdePrediccion(h) {
    const resultado = {};
    for (const variable of VARIABLES) {
      resultado[variable] = Array.isArray(h[variable]) ? h[variable] : Array(h.time.length).fill(null);
    }
    return resultado;
  }

  function prepararArome(datos, perfil) {
    const base = desdePrediccion(datos.hourly);
    // AROME aporta T850/T500/HR700 en el perfil; no usar la T850 de apoyo GFS.
    for (const variable of ['temperature_850hPa', 'temperature_500hPa', 'relative_humidity_700hPa']) {
      base[variable] = serieAlineada(perfil?.hourly, variable, datos.hourly.time);
    }
    return { arome: base, errores: [] };
  }

  // Escala de visibilidad inicial. La leyenda permite activar el resto de niveles.
  function visibleInicial(grupo, variable) {
    if (grupo === 'temperatura') return variable === (
      estado.modelo === CONFIG.modeloAromeHd ? 'temperature_2m' : 'temperature_850hPa');
    if (grupo === 'humedad') return variable === 'relative_humidity_2m';
    return true;
  }

  function nombreFuenteArome(variable) {
    if (estado.modelo !== CONFIG.modeloAromeHd) return 'AROME 2,5 km';
    // Identificación explícita de las variables del complemento isobárico.
    return ['temperature_850hPa', 'temperature_500hPa', 'relative_humidity_700hPa']
      .includes(variable) ? 'AROME 2,5 km' : 'AROME HD 1,3 km';
  }

  function lineaComparativa(nombre, valores, variable, modelo) {
    const lineaBase = linea(nombre + ' · ' + modelo, valores, COLORES_SERIES[variable], 'y', 2.2);
    lineaBase.borderDash = modelo === 'ECMWF' ? [7, 5]
      : modelo === 'ICON-EU' ? [2, 4] : [];
    lineaBase.spanGaps = false;
    lineaBase.pointHoverRadius = 4;
    return lineaBase;
  }

  function graficoSeries(grupo, etiquetas, variables, tituloEje, limites = {}) {
    const globales = estado.modelo === 'ncep_gfs_seamless';
    const comparacion = estado.comparacion || {};
    const modelos = globales
      ? [['GFS', comparacion.gfs], ['ECMWF', comparacion.ecmwf], ['ICON-EU', comparacion.icon]]
      : [['AROME', comparacion.arome]];
    const datasets = [];
    // Agrupar por variable para comparar visualmente los modelos del mismo nivel.
    for (const [variable, nombre] of variables) {
      for (const [modelo, series] of modelos) {
        const datos = series?.[variable];
        if (datosValidos(datos)) {
          const fuente = modelo === 'AROME' ? nombreFuenteArome(variable) : modelo;
          const dataset = lineaComparativa(nombre, datos, variable, fuente);
          dataset.hidden = !visibleInicial(grupo, variable);
          dataset.metvlcVariable = variable;
          datasets.push(dataset);
        }
      }
    }
    return {
      type: 'line',
      data: { labels: etiquetas, datasets },
      options: {
        ...opcionesComunes(etiquetas.length),
        plugins: {
          ...opcionesComunes().plugins,
          ...(window.MetVlcUmbrales
            ? { bandasOperativas: window.MetVlcUmbrales.configuracion(grupo) }
            : (grupo === 'temperatura' ? {
              bandasOperativas: {
                soloSiVariable: 'temperature_850hPa',
                bandas: [
                  { desde: UMBRALES_850[0], hasta: UMBRALES_850[1], etiqueta: 'T850 · 20–24 °C', color: 'rgba(242,192,60,.13)' },
                  { desde: UMBRALES_850[1], hasta: UMBRALES_850[2], etiqueta: 'T850 · 24–28 °C', color: 'rgba(231,138,51,.16)' },
                  { desde: UMBRALES_850[2], hasta: 55, etiqueta: 'T850 ≥ 28 °C', color: 'rgba(219,81,69,.15)' }
                ]
              }
            } : {})),
          tooltip: {
            ...opcionesComunes().plugins.tooltip,
            callbacks: {
              title: items => {
                if (!items.length) return '';
                const fecha = estado.datos?.hourly?.time?.[items[0].dataIndex];
                return fecha ? formatearFechaHora(fecha) : '';
              }
            }
          }
        },
        scales: {
          x: escalaX(),
          y: {
            ...limites,
            title: { display: true, text: tituloEje }
          }
        }
      }
    };
  }

  function graficoPrecipitacion(etiquetas) {
    const globales = estado.modelo === 'ncep_gfs_seamless';
    const comparacion = estado.comparacion || {};
    const modelos = globales
      ? [['GFS', comparacion.gfs], ['ECMWF', comparacion.ecmwf], ['ICON-EU', comparacion.icon]]
      : [['AROME', comparacion.arome]];
    const datasets = [];
    for (const [modelo, serie] of modelos) {
      if (!datosValidos(serie?.precipitation)) continue;
      datasets.push({
        type: 'bar',
        label: 'Precipitación · ' + (modelo === 'AROME'
          ? nombreFuenteArome('precipitation') : modelo),
        data: serie.precipitation,
        backgroundColor: modelo === 'ECMWF' ? 'rgba(25,139,145,.65)'
          : modelo === 'ICON-EU' ? 'rgba(140,90,178,.65)' : 'rgba(39,132,207,.65)',
        borderColor: modelo === 'ECMWF' ? '#198b91'
          : modelo === 'ICON-EU' ? '#8054a9' : COLORES_SERIES.precipitation,
        borderWidth: 1,
        barPercentage: .82,
        categoryPercentage: .8
      });
    }
    return {
      type: 'bar',
      data: { labels: etiquetas, datasets },
      options: {
        ...opcionesComunes(etiquetas.length),
        scales: {
          x: escalaX(),
          y: { beginAtZero: true, title: { display: true, text: 'Precipitación (mm/h)' } }
        }
      }
    };
  }

  // DPV de AROME exclusivamente; valores calculados con T y HR de la misma hora.
  // 0,6108 exp(17,27*T/(T+237,3)) * (1-HR/100), resultado en kPa.
  function calcularDpvArome(perfil, tiemposBase) {
    const h = perfil?.hourly;
    const temp = serieAlineada(h, 'temperature_2m', tiemposBase);
    const humedad = serieAlineada(h, 'relative_humidity_2m', tiemposBase);
    const dpv = temp.map((t, i) => {
      const hr = humedad[i];
      if (t == null || hr == null || !Number.isFinite(t) || !Number.isFinite(hr) ||
          t < -90 || t > 65 || hr < 0 || hr > 100) return null;
      return Math.max(0, 0.6108 * Math.exp(17.27 * t / (t + 237.3)) * (1 - hr / 100));
    });
    return { dpv, temperatura: temp, humedad };
  }

  function renderizar(datos) {
    const h = datos.hourly;
    const etiquetas = h.time.map(formatearEtiquetaEje);
    crearGrafico('termico', 'graficoTermico', graficoSeries('temperatura', etiquetas, [
      ['temperature_2m', '2 m'],
      ['temperature_850hPa', '850 hPa'],
      ['temperature_500hPa', '500 hPa']
    ], 'Temperatura (°C)'));
    crearGrafico('humedad', 'graficoHumedad', graficoSeries('humedad', etiquetas, [
      ['relative_humidity_2m', 'Superficie (2 m)'],
      ['relative_humidity_700hPa', '700 hPa']
    ], 'Humedad relativa (%)', { min: 0, max: 100 }));
    crearGrafico('viento', 'graficoViento', graficoSeries('viento', etiquetas, [
      ['wind_speed_10m', 'Velocidad 10 m'],
      ['wind_gusts_10m', 'Rachas 10 m']
    ], 'Viento (km/h)', { beginAtZero: true }));
    crearGrafico('precipitacion', 'graficoPrecipitacion', graficoPrecipitacion(etiquetas));
    window.MetVlcUmbrales?.actualizarLluvia(datos);
    window.MetVlcUmbrales?.actualizarAvisos(datos);

    const esGlobal = estado.modelo === 'ncep_gfs_seamless';
    const comp = estado.comparacion || {};
    const comparados = [comp.gfs && 'GFS', comp.ecmwf && 'ECMWF',
      comp.icon && 'ICON-EU'].filter(Boolean);
    let aviso = esGlobal
      ? 'Comparación GFS (continua), ECMWF IFS 0,25° ≈25 km (discontinua)'
        + ' e ICON-EU ≈6,5 km (punteada, máximo 5 días). '
        + (comparados.length ? 'Modelos disponibles: ' + comparados.join(' y ') + '.' : 'Ningún modelo comparativo disponible.')
      : (estado.modelo === CONFIG.modeloAromeHd
        ? 'Modo híbrido declarado: AROME HD 1,3 km (malla API ~1,5 km) para superficie, DPV y CAPE nativos; AROME 2,5 km para T850/T500/HR700, CIN/LI y perfil vertical. PBL estimada con Richardson desde el perfil 2,5 km, no PBL nativa. 48 horas.'
        : 'AROME France 2,5 km: series de superficie y niveles de presión. Horizonte máximo de 48 horas.');
    if (comp.errores?.length) aviso += ' Incidencias: ' + comp.errores.join(' | ');
    if (esGlobal && !comp.gfs) aviso += ' Las curvas de GFS no se sustituyen por otro modelo.';
    if (esGlobal && !comp.icon) aviso += ' ICON-EU no está disponible en esta consulta; se conservan los otros modelos.';
    const nodeAviso = document.getElementById('estadoComparacion');
    if (nodeAviso) nodeAviso.textContent = aviso;

    // El panel informa de los máximos previstos sin afirmar procedencia sahariana.
    const notaMasa = document.getElementById('notaMasa850');
    if (notaMasa) {
      const modelosTemperatura = esGlobal
        ? [['GFS', comp.gfs], ['ECMWF', comp.ecmwf], ['ICON-EU', comp.icon]]
        : [[nombreFuenteArome('temperature_850hPa'), comp.arome]];
      const maxima = modelosTemperatura.map(([nombre, series]) => {
        const serie = series?.temperature_850hPa;
        if (!datosValidos(serie)) return nombre + ': sin datos';
        const valores = serie.filter(v => v != null && Number.isFinite(Number(v))).map(Number);
        const maximo = Math.max(...valores);
        const categoria = maximo >= 28 ? '≥ 28 °C'
          : maximo >= 24 ? '≥ 24 °C'
          : maximo >= 20 ? '≥ 20 °C' : '< 20 °C';
        return nombre + ' máx. ' + maximo.toLocaleString('es-ES', { maximumFractionDigits: 1 })
          + ' °C (' + categoria + ')';
      }).join(' · ');
      notaMasa.textContent = maxima + '. Las franjas T850 son orientativas: indican aire cálido,'
        + ' no confirman su origen sahariano ni constituyen umbrales oficiales.'
        + ' La identificación requiere anomalías estacionales y circulación/recorrido del aire.';
    }
    // La HR a 700 hPa se informa, sin asignar nivel de peligro de incendios.
    const notaHr700 = document.getElementById('notaHumedad700');
    if (notaHr700) {
      const datos700 = (esGlobal
        ? [['GFS', comp.gfs], ['ECMWF', comp.ecmwf], ['ICON-EU', comp.icon]]
        : [[nombreFuenteArome('relative_humidity_700hPa'), comp.arome]]
      ).map(([nombre, series]) => {
        const serie = series?.relative_humidity_700hPa;
        if (!datosValidos(serie)) return nombre + ': sin datos';
        const minimo = Math.min(...serie.filter(v =>
          v !== null && v !== undefined && Number.isFinite(Number(v))).map(Number));
        return nombre + ': mínima ' + minimo.toLocaleString('es-ES', { maximumFractionDigits: 0 }) + ' %';
      });
      notaHr700.textContent = 'HR a 700 hPa (informativa): ' + datos700.join(' · ') +
        '. La sequedad en niveles medios no equivale por sí sola a peligro de incendio.';
    }
    const notaTemp = document.getElementById('estadoTemp850');
    if (notaTemp) {
      notaTemp.hidden = false;
      notaTemp.textContent = esGlobal
        ? 'T 2 m, 850 hPa y 500 hPa: mismo nivel, color; GFS continuo, ECMWF discontinuo e ICON-EU punteado (hasta 5 días). Si falta un nivel no se inventa el valor.'
        : estado.modelo === CONFIG.modeloAromeHd
          ? 'T2m: AROME HD 1,3 km visible por defecto. T850 y T500: perfil AROME 2,5 km, activables desde la leyenda. No se usa GFS como sustituto.'
          : 'Temperaturas AROME a 2 m, 850 y 500 hPa. No se usa la temperatura a 850 hPa de apoyo GFS en este gráfico.';
    }
    const notaDireccion = document.getElementById('notaDireccionModelo');
    if (notaDireccion) {
      notaDireccion.textContent = esGlobal
        ? 'Dirección del viento: GFS como referencia (no comparación de direcciones).'
        : estado.modelo === CONFIG.modeloAromeHd
          ? 'Dirección del viento: AROME HD 1,3 km. Las flechas muestran hacia dónde sopla.'
          : 'Dirección del viento: AROME 2,5 km. Las flechas muestran hacia dónde sopla.';
    }
    actualizarTiraDireccionViento(h.time, h.wind_direction_10m);
  }

  return Object.freeze({ consultarGlobales, prepararArome, renderizar, datosValidos, serieAlineada, calcularDpvArome, visibleInicial, UMBRALES_850 });
})();
