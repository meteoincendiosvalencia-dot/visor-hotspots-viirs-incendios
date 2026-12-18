/* MetVlc: tarjetas de índices numéricos por coordenadas, sin mapas adicionales.
   Las rejillas se publican de forma programada en GitHub Pages y nunca se obtienen
   invirtiendo los colores de un PNG. */
'use strict';

(function () {
  const ND_URL = 'https://miguegolas-cell.github.io/visor-ndmi/datos/indices_punto/';
  const FWI_URL = 'datos/combustibles/';
  const IDs = ['ndmi', 'ndvi', 'ffmc', 'dmc', 'dc'];
  const caches = new Map();
  let requestId = 0;

  const $ind = id => document.getElementById(id);
  const fechaEs = iso => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return 'fecha no disponible';
    const [y, m, d] = iso.slice(0, 10).split('-');
    return [d, m, y].join('/');
  };

  function cualitativo(id, value) {
    if (id === 'ndvi') {
      if (value < 0.2) return 'Verdor muy bajo';
      if (value < 0.45) return 'Verdor bajo-medio';
      if (value < 0.7) return 'Verdor alto';
      return 'Verdor muy alto';
    }
    if (id === 'ndmi') {
      if (value < -0.15) return 'Índice de humedad muy bajo';
      if (value < 0) return 'Índice de humedad bajo';
      if (value < 0.2) return 'Índice de humedad intermedio';
      if (value < 0.4) return 'Índice de humedad relativamente alto';
      return 'Índice de humedad alto';
    }
    const limits = id === 'ffmc' ? [82.7, 86.1, 89.2, 93]
      : id === 'dmc' ? [15.7, 27.9, 53.1, 140.7]
      : [256.1, 334.1, 450.6, 749.4];
    const label = ['Muy bajo', 'Bajo', 'Moderado', 'Alto', 'Muy alto'];
    const index = limits.findIndex(bound => value < bound);
    return 'Nivel EFFIS ' + label[index === -1 ? 4 : index];
  }

  function mostrarValor(id, number, detail) {
    const value = $ind('veg-' + id + '-valor');
    const label = $ind('veg-' + id + '-nivel');
    if (!value || !label) return;
    if (!Number.isFinite(number)) {
      value.textContent = '—';
      label.textContent = detail || 'Sin dato válido en esta celda';
      return;
    }
    value.textContent = number.toLocaleString('es-ES', {
      minimumFractionDigits: id === 'ndmi' || id === 'ndvi' ? 3 : 1,
      maximumFractionDigits: id === 'ndmi' || id === 'ndvi' ? 3 : 1
    });
    label.textContent = cualitativo(id, number);
    label.title = detail || '';
  }

  function setMetadata(group, text) {
    const node = $ind('veg-meta-' + group);
    if (node) node.textContent = text;
  }

  function reset() {
    for (const id of IDs) mostrarValor(id, null, 'Consultando…');
    setMetadata('sat', 'Consultando valores satelitales…');
    setMetadata('effis', 'Consultando códigos EFFIS…');
  }

  async function loadSource(root, type, names) {
    const response = await fetch(root + 'manifest.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Manifiesto no publicado');
    const m = await response.json();
    if (!m || !Array.isArray(m.bounds) || m.bounds.length !== 2 ||
        !Number.isInteger(m.width) || !Number.isInteger(m.height) ||
        m.width <= 0 || m.height <= 0 || m.width * m.height > 4_000_000 ||
        !m.archivos || !names.every(name => /^[a-z0-9._-]+$/i.test(m.archivos[name] || ''))) {
      throw new Error('Metadatos de rejilla inválidos');
    }
    const expected = m.width * m.height * (type === 'sat' ? 2 : 4);
    const grids = {};
    await Promise.all(names.map(async name => {
      const url = root + encodeURIComponent(m.archivos[name]) +
        '?v=' + encodeURIComponent(m.publicado_utc || m.consultado_utc || '');
      const binary = await fetch(url);
      if (!binary.ok) throw new Error('Raster numérico ' + name + ' no disponible');
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('El navegador no admite descompresión gzip');
      }
      const decoded = await new Response(
        binary.body.pipeThrough(new DecompressionStream('gzip'))
      ).arrayBuffer();
      if (decoded.byteLength !== expected) {
        throw new Error('Tamaño de rejilla inesperado (' + name + ')');
      }
      grids[name] = new DataView(decoded);
    }));
    return { m, grids, type };
  }

  function getSource(key, loader) {
    if (!caches.has(key)) {
      const promise = loader().catch(error => {
        caches.delete(key); // permitir reintentar tras un fallo de publicación/red
        throw error;
      });
      caches.set(key, promise);
    }
    return caches.get(key);
  }

  function indexAt(m, lat, lon) {
    const [[south, west], [north, east]] = m.bounds;
    if (![south, west, north, east].every(Number.isFinite) ||
        lat < south || lat >= north || lon < west || lon >= east) return -1;
    const x = Math.floor((lon - west) / (east - west) * m.width);
    const y = Math.floor((north - lat) / (north - south) * m.height);
    if (x < 0 || x >= m.width || y < 0 || y >= m.height) return -1;
    return y * m.width + x;
  }

  function pixel(data, name, lat, lon) {
    const { m, grids, type } = data;
    const i = indexAt(m, lat, lon);
    if (i < 0) return null;
    const buffer = grids[name];
    const value = type === 'sat' ? buffer.getInt16(i * 2, true) :
      buffer.getFloat32(i * 4, true);
    if (type === 'sat' && value === m.nodata) return null;
    const scaled = type === 'sat' ? value * m.factor : value;
    return Number.isFinite(scaled) ? scaled : null;
  }

  function update(lat, lon) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const myRequest = ++requestId;
    reset();
    const coords = $ind('veg-coordenadas');
    if (coords) coords.textContent = lat.toFixed(5) + ', ' + lon.toFixed(5);

    getSource('sat', () => loadSource(ND_URL, 'sat', ['ndmi', 'ndvi']))
      .then(data => {
        if (myRequest !== requestId) return;
        for (const id of ['ndmi', 'ndvi']) mostrarValor(id, pixel(data, id, lat, lon));
        setMetadata('sat',
          'Sentinel-2 · última escena regional ' + fechaEs(data.m.ultima_escena_utc) +
          ' · rejilla ~150–200 m/celda; fecha exacta del píxel no disponible.');
      }).catch(error => {
        if (myRequest !== requestId) return;
        for (const id of ['ndmi', 'ndvi']) mostrarValor(id, null, 'Sin dato publicado');
        setMetadata('sat', 'NDMI/NDVI no disponibles: ' + error.message);
      });

    getSource('effis', () => loadSource(FWI_URL, 'effis', ['ffmc', 'dmc', 'dc']))
      .then(data => {
        if (myRequest !== requestId) return;
        for (const id of ['ffmc', 'dmc', 'dc']) mostrarValor(id, pixel(data, id, lat, lon));
        const elapsed = Math.floor((Date.now() -
          Date.parse(data.m.fecha_dato + 'T12:00:00Z')) / 86400000);
        const stale = Number.isFinite(elapsed) && elapsed > 3
          ? ' · DATO ANTIGUO: no usar operativamente.' : '';
        setMetadata('effis',
          'EFFIS · ' + (data.m.modelo || 'modelo regional') + ' ' +
          (data.m.resolucion_fuente || '') + ' · pronóstico ' +
          fechaEs(data.m.fecha_dato) + stale);
      }).catch(error => {
        if (myRequest !== requestId) return;
        for (const id of ['ffmc', 'dmc', 'dc']) mostrarValor(id, null, 'Sin dato publicado');
        setMetadata('effis', 'FFMC/DMC/DC no disponibles: ' + error.message);
      });
  }

  // La consulta de vegetación es independiente del éxito del pronóstico horario.
  // El punto se actualiza al buscar, arrastrar, pinchar o usar geolocalización.
  const oldConsultar = window.consultarPrediccion;
  if (typeof oldConsultar === 'function') {
    window.consultarPrediccion = function (lat, lon, nombre) {
      update(lat, lon);
      return oldConsultar(lat, lon, nombre);
    };
  }
  window.MetVlcIndices = Object.freeze({ update, cualitativo, indexAt, pixel });
}());
