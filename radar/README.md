# MetVlc · Radar y Echo Top (primera versión)
Visor cartográfico Leaflet con límite de la Comunitat Valenciana y cuatro productos de radar regional **Valencia-Cullera** de AEMET: PPI de reflectividad (dBZ), Echo Top 12 dBZ (km s. n. m.), acumulado 1 h (mm), acumulado 6 h (mm).

## Estado
- **Primera versión con importación local manual**, no hay descarga en directo ni tarea periódica.
- La fuente oficial de descarga es https://www.aemet.es/es/eltiempo/observacion/radar?p=CLL&w=1 .
- AEMET documenta GeoTIFF regional en EPSG:4326, hasta las tres últimas imágenes disponibles por producto, radar y hora. Cada producto debe descargarse con la selección correspondiente.
- El usuario elige el tipo de producto y carga su archivo *.tif/*.tiff en el navegador; su clasificación (PPI, Echo Top, acumulado) **no se puede certificar solo por la selección**. Verificar contra el tipo descargado de AEMET.
- La fecha del archivo **no se comprueba**, tampoco se considera captura actual.
- El visor no sube ni almacena el archivo local en GitHub. Todos los rásteres se dibujan en el navegador.
- El mapa no sustituye la interpretación de la documentación de AEMET: la altura Echo Top 12 dBZ no es altura de la cima de nube; la reflectividad no mide mm/h directamente.
- No se añaden georreferenciaciones inventadas ni un simulacro de radar.
- Pendiente de validar con GeoTIFF reales específicos de radar AEMET y diseñar ingestión pública bajo demanda, sin cron y sin tokens en el navegador.

## Uso
1. Abrir la página AEMET del radar Valencia-Cullera, seleccionar el producto deseado y descargar un **GeoTIFF** oficial.
2. En la web MetVlc, seleccionar ese mismo producto y pulsar «Cargar GeoTIFF».
3. Usar mapa base, control de opacidad y navegación; cambiar de producto permite visualizar los otros GeoTIFF que hayas cargado.
4. Si necesitas la lectura cuantitativa exacta de valores y leyendas, utilizar los metadatos ESCALA de AEMET; esta primera versión conserva sus colores originales pero no interpreta automáticamente esa escala.

## Implementación
Se utiliza geotiff.js 2.0.7 en el navegador para leer GeoTIFF EPSG:4326 e imagen RGB(A), Canvas para convertir a PNG y Leaflet imageOverlay para georreferenciar. Límite CV reutilizado desde `../datos/comunitat_valenciana.geojson`. Archivo máximo de 35 MB, y límite de 8 MP para evitar congelaciones.

AEMET: https://www.aemet.es/es/eltiempo/observacion/radar/ayuda
