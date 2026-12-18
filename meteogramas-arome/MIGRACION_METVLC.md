# Migración de Meteogramas MetVlc · 18/12/2026

**Origen:** https://github.com/miguegolas-cell/meteogramas-metvlc (commit `42bcabf61120dad95f95455a3acb42276f102cc0`, MetVlc 6.9.7).

**Destino de la copia:** https://github.com/meteoincendiosvalencia-dot/visor-hotspots-viirs-incendios/tree/main/meteogramas-arome

**Visor:** https://meteoincendiosvalencia-dot.github.io/visor-hotspots-viirs-incendios/meteogramas-arome/

## Alcance
- Copiados con SHA Git idéntico los 29 archivos del proyecto de origen que no pertenecen a `.github/workflows`, incluidos HTML, JavaScript, CSS, datos, pruebas y scripts Python.
- Copia selectiva en carpeta propia `meteogramas-arome/`. No se modifica la portada ni ningún visor existente del destino. El original permanece intacto.
- Los **7 workflows del repositorio original** NO están copiados al destino ni habilitados: ninguna tarea programada antigua se activa con esta migración.
- Los scripts Python quedan almacenados como código, pero no se ejecutan sin un workflow o una acción manual adicional.

## Dependencias y fechas
- Datos `datos/observaciones_aemet.json`, `datos/observaciones_siar.json` y `datos/combustibles/*.gz`: son instantáneas de la cuenta original. Sin flujos de actualización, no se refrescan automáticamente; consultar fechas en sus manifiestos.
- La funcionalidad de índices NDMI/NDVI numéricos de `vegetacion-v1.js` **sigue vinculada a** `https://miguegolas-cell.github.io/visor-ndmi/datos/indices_punto/` hasta que se decida migrar esos ~1,27 MB de datos o conectarla a una fuente actual comprobada.
- La previsión consulta los endpoints externos Open-Meteo configurados en el código original. No se han sustituido modelos ni mezclado fuentes.

## Validación
- Integridad de los 29 archivos copiados comprobada mediante SHA de blob idéntico al original.
- Comprobadas sintaxis de los cuatro JavaScript principales.
- Comprobado que ningún archivo previo del repositorio destino ha cambiado en el árbol preparado.
- **Pendiente:** probar desde navegador que el visor, sus datos y las consultas de predicción se visualizan bien en la ruta publicada.

Se ha mantenido la versión técnica original para evitar alteraciones funcionales durante la migración.
