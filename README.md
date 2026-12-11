# MetVlc · Últimos puntos calientes VIIRS

Visor Leaflet de anomalías térmicas para la Comunitat Valenciana, con fuentes NASA FIRMS VIIRS NOAA-20 y NOAA-21 (375 m). Este repositorio reemplaza la versión histórica que dependía de Suomi-NPP.

## Funcionalidades
- Periodos móviles de 24, 48, 72 horas y 7 días.
- Puntos geolocalizados, antigüedad por colores y ficha con fecha, confianza y potencia radiativa (FRP).
- Filtro geográfico mediante el límite autonómico real, no una caja rectangular.
- Descargar KML completo o seleccionando dos esquinas.
- Modelos de combustible Scott-Burgan 2021: mismo conjunto de mosaicos, leyenda y paleta del visor de vegetación; actualmente cubren solo la provincia de Valencia, aunque las anomalías se filtran para toda la Comunitat Valenciana.
- Pendiente ICV 2018: 100 mosaicos propios EPSG:3857 de 25 m derivados del GeoTIFF original (5 m), con georreferenciación validada. No se usa un WMS alternativo.
- Sin NDMI.

## Actualización exclusivamente manual con NASA FIRMS

**No hay `schedule`, cron ni actualizaciones automáticas** en los workflows propios del visor. GitHub Pages sí vuelve a publicar la web cuando cambian archivos del repositorio (comportamiento normal del alojamiento).

Fuente: API Area CSV de NASA FIRMS, NOAA-20 y NOAA-21, con cuatro peticiones por actualización manual para cubrir hasta siete días. Los datos se recortan a la Comunitat Valenciana y se generan los GeoJSON de 24, 48, 72 horas y 7 días.

1. Obtener la clave gratuita MAP_KEY en https://firms.modaps.eosdis.nasa.gov/api/map_key/ y guardarla como secreto `FIRMS_MAP_KEY` en Settings → Secrets and variables → Actions. La clave no debe incluirse en el código público.
2. En el visor pulsar **Actualizar datos VIIRS · Ejecutar script**. Este control abre el workflow de GitHub Actions porque GitHub Pages no puede ejecutar un workflow privado directamente sin autenticación.
3. En GitHub Actions, con sesión iniciada, pulsar **Run workflow → main → Run workflow** para lanzar una sola ejecución.
4. Cuando la ejecución aparezca en verde, volver al visor y pulsar **Cargar última captura** para consultar los GeoJSON recién publicados. Este botón no realiza nuevas peticiones a NASA.
5. Cada ejecución manual realiza cuatro peticiones a NASA y publica los nuevos datos solo tras verificar las respuestas. Si una descarga falla, los anteriores GeoJSON se mantienen.

**Visor:** https://meteoincendiosvalencia-dot.github.io/visor-hotspots-viirs-incendios/

La primera actualización real se verificó el 11/12/2026; no se generan detecciones de prueba. Un cero en las detecciones no garantiza ausencia de incendios: puede haber nubes, observaciones intermitentes o incendios por debajo de la sensibilidad del satélite. La hora de consulta no equivale a la hora del último paso del satélite.

Si una ejecución no puede publicar cambios, revisar Settings → Actions → General → Workflow permissions → Read and write permissions.

## Fuentes
- NASA FIRMS Area API: https://firms.modaps.eosdis.nasa.gov/api/area/
- Cartografía y leyenda Scott-Burgan: https://meteoincendiosvalencia-dot.github.io/visor-vegetacion/
- Límite Comunitat Valenciana: copia del mismo GeoJSON usado en el visor de vegetación.

## Advertencia
Una detección térmica puede corresponder a un incendio, una fuente industrial u otra anomalía; no representa un perímetro de incendio ni sustituye los canales oficiales de emergencia.
