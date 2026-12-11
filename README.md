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

## Activación de NASA FIRMS y programación horaria

La actualización consulta la API **Area CSV** de NASA FIRMS, filtrada a la Comunitat Valenciana y a los satélites NOAA-20 y NOAA-21. Hace cuatro peticiones por actualización: cinco días recientes y dos días anteriores para cada satélite. La API solo permite entre 1 y 5 días por petición. Los datos se recortan por el polígono real, se eliminan duplicados y se generan GeoJSON móviles de 24, 48, 72 horas y 7 días.

1. Solicitar una clave gratuita **MAP_KEY** en https://firms.modaps.eosdis.nasa.gov/api/map_key/ . NASA la envía por correo electrónico.
2. En la configuración del repositorio, abrir **Settings → Secrets and variables → Actions → Secrets → New repository secret**. Usar exactamente FIRMS_MAP_KEY como nombre y pegar allí la clave. Nunca introducir la clave en el código ni compartirla por chat.
3. Ejecutar una prueba **manual** en **Actions → VIIRS · NASA FIRMS · actualización de puntos calientes → Run workflow → main**. Comprobar que todas las pruebas, las cuatro consultas y la publicación terminan correctamente, y que datos/hotspots/manifest_hotspots.json tiene status=published y captured_at reciente.
4. Solo DESPUÉS de verificar esta ejecución, abrir **Settings → Secrets and variables → Actions → Variables → New repository variable**, crear FIRMS_ACTIVO con valor 1. Esto habilita el cron a las **HH:17 UTC** de cada hora. GitHub puede retrasar algunas ejecuciones programadas. Sin esta variable, los trabajos programados quedan omitidos y no se consulta NASA.
5. Para pausar las actualizaciones, cambiar FIRMS_ACTIVO a 0 o eliminar la variable. El visor sigue mostrando los últimos datos publicados, con la fecha de captura.
6. Si un workflow no puede publicar cambios, revisar **Settings → Actions → General → Workflow permissions → Read and write permissions**.

**Visor:** https://meteoincendiosvalencia-dot.github.io/visor-hotspots-viirs-incendios/

Mientras no haya una descarga real, manifest_hotspots.json se mantiene en pending. Nunca se generan detecciones ficticias en la web. Un cero en los conteos de detecciones no garantiza ausencia de incendios: puede haber nubes, observaciones intermitentes o incendios por debajo de la sensibilidad del satélite. La hora de captura de la API no equivale a la hora del último paso del satélite.

Si la API devuelve un error o un CSV con formato inválido, el workflow falla y conserva los productos anteriores sin publicarlos como nuevos. Se valida la estructura antes de sustituir los archivos, sin mostrar la MAP_KEY en las salidas.

## Fuentes
- NASA FIRMS Area API: https://firms.modaps.eosdis.nasa.gov/api/area/
- Cartografía y leyenda Scott-Burgan: https://meteoincendiosvalencia-dot.github.io/visor-vegetacion/
- Límite Comunitat Valenciana: copia del mismo GeoJSON usado en el visor de vegetación.

## Advertencia
Una detección térmica puede corresponder a un incendio, una fuente industrial u otra anomalía; no representa un perímetro de incendio ni sustituye los canales oficiales de emergencia.
