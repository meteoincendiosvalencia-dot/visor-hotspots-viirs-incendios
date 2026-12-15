# MetVlc · Últimos rayos (recuperación)
Este visor está alojado provisionalmente en \`/rayos/\` del repositorio de VIIRS para mantenerlo operativo sin crear una cuenta o servidor nuevo. No interfiere con el visor VIIRS.

## Funciones
- Leaflet, OSM, satélite Esri y relieve Esri.
- Filtros de 24/48/72 horas y opción «Todos los registros».
- Antigüedad por colores, ficha con hora y coordenadas; no se atribuye hora si el KML no la incluye de forma inequívoca.
- Scott-Burgan de la provincia de Valencia, reutilizado del visor de vegetación; pendiente ICV 2018 desde el repositorio de VIIRS. Sin NDMI.
- Exportar KML, guardar GeoJSON, importar KML/KMZ/GeoJSON localmente y pantalla completa.
- No hay trabajos programados ni rayos de prueba. Si no existen datos, el visor lo informa.

## Fuente y estado
La referencia oficial es [SIGIF/GVA](https://meteo.prevencionincendiosgva.es/Rayos), que ofrece KMZ diarios de los últimos siete días. El usuario ha descargado manualmente el KMZ `kmz24_202612151005.kmz` usando `https://prevencionincendiosgva.es/Meteorologia/GetRayos24hKML` (15/12/2026). El archivo es válido: contiene un `doc.kml` con raíz `<Document xmlns="http://www.opengis.net/kml/2.2">`, seis estilos y cero `Placemark`. Se confirma que el enlace entrega KMZ y que GitHub Actions accede correctamente (ejecución satisfactoria del 15/12/2026). Sigue sin validarse el formato exacto de un KMZ con impactos. La última descarga comunicada por SIGIF en su propia web (consultada el 15/12/2026) es del 06/12/2026, por lo que NO se presentan registros como actuales.

La capa pública se carga de \`rayos/datos/rayos_historico.geojson\` con su manifiesto \`rayos/datos/manifest_rayos.json\`. Actualmente no contiene puntos reales importados. Los archivos KML/KMZ seleccionados por un visitante se procesan solo en su navegador; **no** actualizan el repositorio ni se comparten con otros usuarios.

## Publicación manual desde SIGIF
Para publicar datos compartidos, el administrador debe disponer de URLs HTTPS de KMZ/KML oficiales (pueden ser varias para completar 72 h):
1. Entrar en la página SIGIF, descargar o localizar el enlace de los archivos KMZ de las últimas fechas.
2. En la pestaña Actions del repositorio abrir **SIGIF · Rayos · importar KMZ/KML (manual)**.
3. Ejecutar \`Run workflow\`. El campo \`source_urls\` lleva precargada la URL histórica \`https://prevencionincendiosgva.es/Meteorologia/GetRayos24hKML\`; puede sustituirse por un KMZ/KML oficial vigente. **Este enlace se ha validado en GitHub Actions el 15/12/2026, pero su respuesta contiene cero impactos.**
4. Si el KML no incluye timestamps UTC claros no se publica como rayo de las últimas 72 h. Si la descarga falla se mantienen los datos anteriores.
5. Si hay impactos validables, el script escribe el GeoJSON (ventana de 72 h), hace commit y solicita expresamente la compilación de GitHub Pages mediante API. Si el KMZ está vacío, el proceso termina correctamente pero conserva los datos anteriores. No se ha verificado una publicación con impactos reales.

Script: \`scripts/actualizar_rayos_sigif.py\`, sin dependencias externas de Python.

## Limitaciones importantes
- SIGIF y su formato de descarga pueden cambiar. El KML adjunto en diciembre de 2026 no contenía descargas, pero validó el formato de archivo vacío. El workflow aún no se ha probado de extremo a extremo en GitHub Actions con rayos reales.
- El visor incluye enlace directo de descarga KMZ de 24 h y botón para importarlo localmente, sin cuenta GitHub. El botón «Actualizar datos de rayos» y su JavaScript ya están integrados. Para hacerlo operativo, debe desplegarse en el Worker Cloudflare la ruta POST /api/update/rayos con los inputs source_urls y allow_empty=false. El Worker desplegado no es editable desde GitHub y su configuración todavía no está verificada.
- La coordenada de una descarga tiene incertidumbre de detección. La proximidad espacial de un rayo a un incendio no prueba su causalidad.
- Cuando se cree un repositorio dedicado \`meteoincendiosvalencia-dot/visor-rayos-incendios\`, trasladar \`rayos/\` y ajustar las rutas a combustibles/pendiente; mantener un único lugar oficial.
