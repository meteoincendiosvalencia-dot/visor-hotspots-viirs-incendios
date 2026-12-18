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
