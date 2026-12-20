# Precipitación observada: actualización manual

31 estaciones seleccionadas por proximidad (no constituye una validación de cuenca 
aportante): 18 AVAMET, 13 SAIH CHJ publicados por AVAMET. Las coordenadas de SAIH 
se vinculan por topónimo al inventario auxiliar; no equivalen a georreferenciación
certificada. Se ha sustituido Algar Embalse por Algar de Palància (1 km) hasta 
confirmar coordenadas exactas. Benimantell queda pendiente.

## Activación (una vez)
1. Confirmar con AVAMET la reutilización no comercial de las mediciones de ambas
   redes y la consulta puntual. La web muestra CC BY-NC-ND 4.0, pero no se presupone
   autorización para extracción y redistribución automatizada de datos de terceros.
   Fuente: https://www.avamet.org/politicacookies.php.
2. En Cloudflare, editar el Worker existente metvlc-avamet-update sin sustituir el
   código: añadir a operations en handleMetVlcPublicUpdate:
   `'/api/update/precipitacion':{name:'precipitacion',repo:'visor-hotspots-viirs-incendios',file:'actualizar-precipitacion-manual.yml'}`
   Ajustar cooldownSeconds para precipitacion a 900 sin alterar las demás
   operaciones. Conservar secret METVLC_GITHUB_TOKEN y binding AVAMET_RATE_LIMIT;
   confirmar permisos Actions read/write para este repo. Límite diario recomendado 12.
   La ruta es POST y debe aceptar el mismo origen permitido de Github Pages.
   El KV no es un bloqueo transaccional: el workflow verifica además el intervalo 
   desde la última captura y serializa las ejecuciones.
3. Tras confirmar ambos pasos, cambiar enabled a true en
   hidrologia-saih/datos/precipitacion_config.json.
4. Pulsar Actualizar precipitaciones; HTTP 202 solo significa solicitud aceptada.
   Tras completar Actions y publicar GitHub Pages, pulsar Cargar últimos datos.
   El visor lee la captura directamente del JSON público en main (raw GitHub),
   sin esperar al redepliegue de Pages; la caché del proveedor puede retrasarla.
   
No hay cron ni polling. El visitante no accede a GitHub.
Los acumulados son exactamente los de AVAMET: hoy y ventanas de 1/4/8/12/24/48/72 h.
Se descartan los acumulados de mes y año. Se consultan las dos tablas de la misma página,
se conservan los ceros y los nulos, y se valida cada fecha local Europe/Madrid.
La captura se rechaza si faltan más de la mitad de estaciones o si menos de
cinco tienen fecha reciente. El mapa señala datos con más de 90 minutos como
antiguos; la fecha de captura no equivale a la de la medición.
Los caudales instantáneos permanecen pendientes de una fuente autorizada.
No utilizar como sistema operativo de alertas.
