# Peligro de incendios AEMET — migración selectiva (18/12/2026)

- **Origen:** https://github.com/miguegolas-cell/metvlc-peligro-incendios.
- **Destino:** https://github.com/meteoincendiosvalencia-dot/visor-hotspots-viirs-incendios/tree/main/peligro-incendios-aemet
- **Visor web:** https://meteoincendiosvalencia-dot.github.io/visor-hotspots-viirs-incendios/peligro-incendios-aemet/
- **Alcance:** copia de todos los archivos del repositorio original salvo `.github/workflows/actualizar-aemet-peligro.yml`.
- **Datos:** los 8 mapas originales (D00–D07) están fechados entre el 8 y el 15 de diciembre de 2026, según `docs/layers.json`. Son datos archivados, NO datos operativos vigentes.
- **Protección:** no se sobrescribe ningún archivo de los visores nuevos. El repositorio original permanece intacto.
- **Automatización:** el workflow antiguo no se migra ni se habilita; el script Python permanece únicamente como código fuente.
- **Seguridad:** se añade un aviso de datos históricos en `docs/index.html`.
- **Pruebas pendientes:** comprobar el visor y los mapas en navegador tras el despliegue de GitHub Pages; para uso operativo habrá que conseguir datos nuevos y verificar su fecha.

## Recuperación de actualizaciones (18/12/2026)
- Workflow revisado y adaptado: `.github/workflows/actualizar-ipif-aemet.yml` en la raíz del repositorio de destino. **Un único disparo diario**, además de ejecución manual y prueba inicial con cambio de workflow. No se han importado los otros workflows históricos.
- El trabajo ejecuta `scripts/process_aemet_peligro.py` desde `peligro-incendios-aemet/`, sin cambiar fuentes ni coordenadas.
- Se rechazan archivos cuya emisión esté más de 2 días atrasada, emisiones futuras inesperadas, varios días base mezclados o mapas sin datos válidos.
- Los cambios solo se publican si finaliza correctamente la descarga y validación. En caso de fallo se conservan los mapas anteriores y el visor muestra un aviso según `base_date_aemet`.
- La franja del aviso visible se actualiza automáticamente según las fechas del JSON; ya no está fijada al 8/12/2026.
- Solo se incorporan los PNG y metadatos procesados; la descarga binaria no se versiona en cada actualización.
- Requiere que Actions esté habilitado y pueda escribir el repositorio. La disponibilidad real de la descarga AEMET y el resultado del primer workflow se comprueban por separado.
