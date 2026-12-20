# SiAR · Precipitación observada

Fuente: Ministerio de Agricultura (MAPA), https://servicio.mapa.gob.es/siarweb/.
Manual: https://servicio.mapa.gob.es/siarweb/documentos/manuales/ManualTecnico_WEB_API_SIAR.pdf.
Se solicita el catálogo oficial y se selecciona la estación activa más cercana a cada
embalse o aforo del inventario (máximo 25 km); se deduplican estaciones. La proximidad
no garantiza pertenencia a la cuenca aportante. Se consulta la cuota antes de
solicitar las observaciones y se aborta si no permite la ventana completa.
Se requieren intervalos completos de 30 minutos UTC, según la documentación oficial
de datos publicados del SIAR; el día civil usa Europe/Madrid. Sin datos: nulo.
No se publican credenciales ni se muestran datos inventados; errores conservan
la captura previa. La API y la representación real deben validarse con la primera ejecución.

## Activación
1. Guardar SIAR_API_TOKEN en Actions secrets del repositorio.
2. En Actions, seleccionar SIAR · Precipitación observada (manual) y Run workflow en main.
3. Verificar el resultado y la fecha de las observaciones. Pulsar Cargar últimos datos en el visor.
4. En el Worker existente metvlc-avamet-update añadir la operación POST
   `'/api/update/precipitacion-siar':{name:'precipitacion-siar',repo:'visor-hotspots-viirs-incendios',file:'actualizar-precipitacion-siar-manual.yml'}`.
   Mantener las rutas previas. Aplicar intervalo mínimo de 900 s y máximo 12 solicitudes diarias.
5. Tras validar la ruta, cambiar enabled a true en datos/precipitacion_siar_config.json.
   El botón del visor se habilita; no hay cron, sondeo automático ni solicitudes
   de visitantes directamente a la API SIAR.
