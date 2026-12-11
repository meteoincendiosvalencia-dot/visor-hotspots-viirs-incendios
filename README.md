# MetVlc · Últimos puntos calientes VIIRS

Visor Leaflet de anomalías térmicas para la Comunitat Valenciana, con fuentes NASA FIRMS VIIRS NOAA-20 y NOAA-21 (375 m). Este repositorio reemplaza la versión histórica que dependía de Suomi-NPP.

## Funcionalidades
- Periodos móviles de 24, 48, 72 horas y 7 días.
- Puntos geolocalizados, antigüedad por colores y ficha con fecha, confianza y potencia radiativa (FRP).
- Filtro geográfico mediante el límite autonómico real, no una caja rectangular.
- Descargar KML completo o seleccionando dos esquinas.
- Modelos de combustible Scott-Burgan 2021: mismo conjunto de mosaicos, leyenda y paleta del visor de vegetación; actualmente cubren solo la provincia de Valencia, aunque las anomalías se filtran para toda la Comunitat Valenciana.
- Pendiente preparada, pero no publicada hasta incorporar un archivo georreferenciado real.
- Sin NDMI.

## Activación

1. En GitHub Settings > Pages, elegir Deploy from a branch, rama main y carpeta /(root). Guardar.
2. Obtener gratuitamente una clave de la API NASA FIRMS en https://firms.modaps.eosdis.nasa.gov/api/area/
3. En Settings > Secrets and variables > Actions > New repository secret, crear FIRMS_MAP_KEY. No incluir la clave en el código ni compartirla en el chat.
4. En Actions, abrir Actualizar puntos calientes VIIRS NOAA-20 y NOAA-21 (manual), seleccionar Run workflow en main y ejecutar UNA VEZ. No hay programación automática.
5. Si GitHub devuelve un error de escritura del repositorio, comprobar Settings > Actions > General > Workflow permissions > Read and write permissions.
6. URL pública una vez activado Pages: https://meteoincendiosvalencia-dot.github.io/visor-hotspots-viirs-incendios/

La primera vista mostrará "Pendiente de la primera actualización real" mientras el archivo de observaciones siga vacío. NO se generan detecciones de prueba en producción.

Cada ejecución hace cuatro peticiones a la API de NASA (dos bloques de fechas por satélite) y solo publica datos si todas las consultas devuelven un CSV válido. Los archivos previos permanecen intactos ante errores de descarga.

## Fuentes
- NASA FIRMS Area API: https://firms.modaps.eosdis.nasa.gov/api/area/
- Cartografía y leyenda Scott-Burgan: https://meteoincendiosvalencia-dot.github.io/visor-vegetacion/
- Límite Comunitat Valenciana: copia del mismo GeoJSON usado en el visor de vegetación.

## Advertencia
Una detección térmica puede corresponder a un incendio, una fuente industrial u otra anomalía; no representa un perímetro de incendio ni sustituye los canales oficiales de emergencia.
