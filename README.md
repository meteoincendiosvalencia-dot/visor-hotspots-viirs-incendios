# MetVlc · Últimos puntos calientes VIIRS

Visor Leaflet de anomalías térmicas para la Comunitat Valenciana, con fuentes NASA FIRMS VIIRS NOAA-20 y NOAA-21 (375 m). Este repositorio reemplaza la versión histórica que dependía de Suomi-NPP.

## Funcionalidades
- Periodos móviles de 24, 48, 72 horas y 7 días.
- Puntos geolocalizados, antigüedad por colores y ficha con fecha, confianza y potencia radiativa (FRP).
- Filtro geográfico mediante el límite autonómico real, no una caja rectangular.
- Descargar KML de detecciones completo o seleccionando dos esquinas.
- Dibujo manual de un polígono sobre el mapa; superficie planimétrica aproximada en hectáreas y km², longitud de perímetro, vértices arrastrables, deshacer/borrar y exportación del contorno a GeoJSON y KML. Recuento de detecciones VIIRS dentro del contorno para el periodo elegido. El polígono **no equivale a un perímetro quemado verificado**.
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


## Delimitación manual de superficie aproximada

1. En el panel derecho pulsa **Dibujar polígono**. La selección rectangular de puntos se desactiva temporalmente para evitar confusiones.
2. Pulsa sobre el mapa para señalar los vértices del contorno (mínimo tres), evitando lados cruzados. Los vértices son arrastrables.
3. Pulsa **Cerrar polígono**. Se calculará superficie aproximada (ha y km²), longitud del contorno (km) y número de puntos calientes del periodo seleccionado que quedan dentro.
4. Si necesitas ajustar el área, arrastra los puntos blancos con borde rojo. Un movimiento que cruce los lados del polígono cerrado se deshace.
5. Exporta el contorno a **GeoJSON** o **KML**. También puedes iniciar uno nuevo o borrar el existente.

**Cómo se calcula:** la superficie es el área geodésica aproximada de un polígono manual sobre una esfera terrestre (radio medio 6.371.008,8 m). Se informa como superficie **planimétrica**, sin pendiente topográfica. El perímetro usa la fórmula Haversine. No requiere clave ni llamadas al servidor, y funciona incluso si se consultan detecciones VIIRS publicadas anteriormente.

**Interpretación:** los puntos calientes VIIRS (375 m) localizan anomalías térmicas durante pasadas del satélite; no representan los bordes de un incendio. La medida reflejará *exclusivamente el contorno elegido por el usuario*, que puede incluir áreas no quemadas o excluir áreas afectadas. No se debe presentar como cartografía oficial de perímetro ni estimación validada de superficie quemada.

## Captación meteorológica SIGIF compartida

El único workflow de captación de estaciones SIGIF/MetPif es [actualizar-metpif-manual.yml](https://github.com/meteoincendiosvalencia-dot/visor-vegetacion/actions/workflows/actualizar-metpif-manual.yml), del repositorio `visor-vegetacion`. Hace una consulta puntual al WFS del ICV (`0508_METPIF`), valida la respuesta y publica `assets/metpif/observaciones.json`. El script evita nuevas descargas si la captura anterior tiene menos de 15 minutos. No hay cron SIGIF.

Vegetación (incluido DPV), puntos calientes e hidrología leen la misma [captura JSON](https://raw.githubusercontent.com/meteoincendiosvalencia-dot/visor-vegetacion/main/assets/metpif/observaciones.json). Sus botones de actualización apuntan a la misma ruta del Worker, `POST /api/update/metpif`, que debe despachar exclusivamente ese workflow. «Cargar última captura» relee el JSON, no consulta el WFS. Los rayos SIGIF constituyen otro producto (KMZ/KML) y mantienen su workflow independiente.

No trasladar la captura ni crear otro workflow WFS para nuevos visores: reutilizar el JSON y la misma ruta de actualización. La configuración desplegada del Worker no se modifica al editar estas instrucciones.


## Workflows de diagnóstico archivados (21/12/2026)

Los siguientes YAML se conservan en [`.github/workflow-archive/`](.github/workflow-archive/) fuera de la ruta que activa GitHub Actions:

- `diagnostico-harmonie-precipitacion-manual.yml`
- `diagnostico-radar-aemet-manual.yml`

Son pruebas iniciales ya sustituidas por captaciones validadas. No se eliminan sus scripts ni sus datos. Para recuperar un diagnóstico, revisar su contenido y mover el YAML a `.github/workflows/` mediante un commit. La restauración no implica activar actualizaciones periódicas.
