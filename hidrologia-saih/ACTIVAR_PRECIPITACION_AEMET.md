# AEMET OpenData · Precipitación observada
El visor muestra 29 estaciones AEMET seleccionadas mediante las coordenadas del
catálogo de observaciones del 13/11/2026. Para cada uno de los 66 puntos
hidrológicos del inventario auxiliar se eligió la estación pluviométrica más
próxima a un máximo de 25 km. Dos puntos exceden ese radio: Molino Juan Romero
y Montemayor. La proximidad no acredita pertenencia a la cuenca aportante.
No se han utilizado lecturas de noviembre como datos actuales; solo metadatos.

Fuente: https://opendata.aemet.es/ · © AEMET.
API: /api/observacion/convencional/todas. Una descarga manual implica dos
peticiones HTTP (solicitud de URL temporal y descarga JSON). Sin cron,
reintentos ni peticiones de los visitantes a AEMET.

Las observaciones de precipitación son horarias; cada valor prec expresa la
hora anterior a fint (UTC). Se suman solo ventanas contiguas completas de
1/4/8/12/24/48/72 horas y el día civil de Europe/Madrid. Falta de observación:
nulo, nunca cero. La hora final es la última observación de cada estación;
los datos antiguos se señalan en el mapa. Para 48/72 horas se conservan
hasta 80 horas de observaciones y se combinan capturas manuales; si hay huecos
el acumulado permanece sin dato. No se combinan resúmenes diarios con horas.

## Activación
1. Solicitar/renovar clave en https://opendata.aemet.es/ (las claves nuevas
   tienen vigencia de tres meses). Guardarla como secreto de Actions
   AEMET_API_KEY en este repositorio, nunca en el código o el navegador.
2. En Actions, seleccionar AEMET · Precipitación observada (manual) y ejecutar
   Run workflow en main para validar la clave y la primera captura.
   Un 401/403 indica que debe revisarse la clave. Puede fallar si la cobertura
   de observaciones recientes no es suficiente; se conserva la captura anterior.
3. En el Worker existente metvlc-avamet-update, añadir una operación:
   `'/api/update/precipitacion-aemet':{name:'precipitacion-aemet',repo:'visor-hotspots-viirs-incendios',file:'actualizar-precipitacion-aemet-manual.yml'}`
   Mantener las operaciones existentes. Aplicar intervalo de 900 segundos y
   límite diario de 12 a esta nueva operación. El token del Worker debe tener
   permiso Actions read/write para el repositorio. La ruta es POST.
4. Cambiar enabled a true en datos/precipitacion_aemet_config.json únicamente
   tras comprobar los pasos anteriores. La primera actualización desde el visor
   debe devolver 202. Esperar a que termine el workflow, después cargar últimos
   datos; no hay sondeo periódico.

La integración AVAMET anterior sigue conservada pero no se muestra en el visor
ni se activa su workflow. Los datos de caudal y embalse no se modifican.
No utilizar como sistema operativo de alertas.
