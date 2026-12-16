# MetVlc · Nubosidad MTG / EUMETSAT

Visor independiente publicado en GitHub Pages:
https://meteoincendiosvalencia-dot.github.io/visor-hotspots-viirs-incendios/nubosidad-mtg/

## Objetivo
Visualizar, sobre el límite de toda la Comunitat Valenciana, composiciones meteorológicas de EUMETView correspondientes a Meteosat Third Generation (MTG), con comparación opcional de altura nubosa del satélite anterior MSG.

## Fuente y estado real de las capas

- **Cloud Type RGB MTG**: WMS \`mtg_fd:rgb_cloudtype\`. Composición de la que se dispone en EUMETView, **no son los valores numéricos CT 0680**.
- **Cloud Phase RGB MTG**: WMS \`mtg_fd:rgb_cloudphase\`, cualitativa.
- **GeoColour MTG**: WMS \`mtg_fd:rgb_geocolour\`, visualización de nubosidad (acreditación EUMETSAT y NASA).
- **Cloud Top Height MSG**: WMS \`msg_fes:cth\`, **no es el producto 0681 MTG**.
- **Lightning Imager MTG**: WMS opcional \`mtg_fd:li_afa\`, superposición de actividad eléctrica.

Todos los mapas WMS proceden directamente de:
\`https://view.eumetsat.int/geoserver/wms\`.
El visor no descarga imágenes a GitHub, no necesita tokens y no crea GitHub Actions ni tareas recurrentes. El botón «Actualizar vista» solo solicita de nuevo las imágenes disponibles.

## Productos numéricos originales (aún no integrados)
- CT: https://user.eumetsat.int/catalogue/EO:EUM:DAT:0680
- CTTH: https://user.eumetsat.int/catalogue/EO:EUM:DAT:0681

La descarga y el tratamiento de estos NetCDF requieren una cadena adicional de ingestión y georreferenciación, respetando la licencia de cada colección. Hasta entonces **no se ofrecen valores por píxel de tipo, altura, temperatura ni presión del techo nuboso MTG**.

## Limitaciones verificadas
- WMS y nombres de capas avalados por EUMETView y documentación externa, pero **no se ha conseguido probar una respuesta GetMap ni renderizar el mapa en una sesión real**. La validación queda pendiente desde navegador.
- No se obtiene automáticamente la fecha exacta de observación de EUMETView; por tanto, no se etiqueta como dato en tiempo real ni se ofrece reproducción temporal sin una lectura fiable de la dimensión TIME del WMS.
- Para evitar confusión, CTH de MSG se etiqueta explícitamente como una fuente distinta a CTTH de MTG.
- Las composiciones RGB requieren sus leyendas oficiales, no se extrapolan valores numéricos a partir de colores.
- Datos satelitales orientativos; no son radar Echo Top ni deben emplearse como única fuente para decisiones operativas de emergencia.
- La capa de relámpagos \`li_afa\` representa radiación óptica asociada a actividad eléctrica en nubes y no equivale a descargas nube-tierra SIGIF.

## Renderizado y zoom (corrección)
- Las imágenes WMS se solicitan como un único **GetMap por extensión visible** (con margen de un 30 %) y se colocan como imagen georreferenciada. Esto evita la carga fragmentada de teselas WMS durante zoom y desplazamiento.
- La imagen previa se conserva mientras llega la nueva y se reemplaza después de cargarse, sin introducir una programación automática.
- Se utiliza EPSG:3857 para encajar en Leaflet y se reintenta con EPSG:4326 si falla el primero. El fallback EPSG:4326 es aproximado por la proyección y se reserva para compatibilidad.
- El servidor puede seguir ofreciendo huecos por falta de datos o fallos de su servicio; la visualización debe verificarse desde el navegador.

## Fecha y hora del fotograma
- `fecha-imagen.js` consulta `GetCapabilities` de EUMETView desde el navegador y lee los instantes ofrecidos por la dimensión WMS `TIME` de la capa seleccionada.
- La fecha se presenta en horario `Europe/Madrid` solo **después de cargar correctamente la imagen con ese instante solicitado en `GetMap&TIME=...`**. Así no se confunde la hora de consulta con la hora de observación.
- Si no se puede leer `GetCapabilities` por CORS, bloqueo de red, ausencia de tiempos válidos o error del servicio, se muestra claramente que la fecha no está disponible. Se mantiene la imagen sin fecha, sin inventar el dato.
- El botón «Actualizar vista» vuelve a leer los metadatos temporales. El zoom mantiene el mismo fotograma identificado hasta que se solicite uno nuevo.
- La posibilidad de consultar metadatos de EUMETView desde el navegador sigue pendiente de verificación visual en el sitio publicado.

## Conexión de la hora de imagen a Cloudflare
La lectura directa de GetCapabilities puede fallar por CORS o por un XML excesivo. El visor consulta prioritariamente:
\`GET https://metvlc-avamet-update.miguegolas.workers.dev/api/eumetview/time?layer=mtg_fd%3Argb_cloudtype\`

La ruta debe incorporarse y desplegarse manualmente en el **Worker Cloudflare existente**. El código de la web ya está adaptado, pero un commit en GitHub **no despliega** Cloudflare Workers. El Worker:
- Acepta únicamente cinco capas fijas de EUMETView; no permite URL arbitrarias.
- Lee GetCapabilities WMS para el namespace de la capa y, si falta el tiempo, prueba las capacidades generales.
- Devuelve solo la última marca TIME publicada por EUMETView.
- Conserva las rutas AVAMET/VIIRS/SIGIF y el uso de KV.
- Usa caché de 180 segundos y **no inicia GitHub Actions**.
- Si no puede obtener TIME, devuelve un error y el visor no inventa la fecha.

La integración no se puede considerar probada de extremo a extremo hasta desplegar el Worker y verificar la respuesta real de EUMETView.

## Próximos pasos técnicos
1. Validar visualmente GetMap WMS desde un navegador y la disponibilidad/actualidad del fotograma.
2. Consultar GetCapabilities para descubrir las marcas temporales disponibles, horarios y estilos reales; incorporar un control de animación solo cuando sean verificables.
3. Diseñar la cadena CTTH MTG 0681 con EUMETSAT Data Store y el procesado de NetCDF, sin publicar credenciales ni prometer automatización.
4. Si la licencia y el servicio permiten redistribución, habilitar una ruta pública de imágenes procesadas; siempre con atribución según las condiciones del producto.

## Atribución
EUMETSAT · EUMETView. La composición GeoColour incluye datos de NASA Black Marble. Ver: https://www.eumetsat.int/about-us/terms-use
