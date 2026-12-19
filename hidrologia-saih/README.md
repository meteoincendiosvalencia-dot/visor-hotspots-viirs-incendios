# MetVlc · Estado hidrológico — SAIH Júcar

Visor cartográfico con tres capas seleccionables: embalses, aforos y pluviómetros.

## Versión inicial (19/12/2026)

- 231 puntos de catálogo: 21 embalses, 45 aforos, 165 pluviómetros. Se visualizan nombres, municipio, ubicación y código de variable.
- Catálogo geográfico auxiliar procedente de https://github.com/carlos-48/chj_saih/blob/main/all_stations_json_to_csv.csv; origen primario de referencia: CHJ SAIH https://saih.chj.es/. Se han omitido todos los valores numéricos de la tabla y los sensores que no pertenecen a los tres grupos; **la fecha de inventario no está verificada y no equivale a estaciones actualmente operativas**.
- Cartografía oficial para contraste: © MITECO: https://www.miteco.gob.es/es/cartografia-y-sig/ide/descargas/agua/capas-saih.html. Su cartografía descargable indica actualización 24/09/2014; este visor usa las coordenadas del catálogo auxiliar, no una descarga del SHP ministerial.
- Recorte no aplicado deliberadamente: la demarcación del Júcar abarca otras provincias además de Valencia. Se incluye el borde de la Comunitat Valenciana desde el GeoJSON ya existente en el repositorio y botones de encuadre.
- Mapa basado en Leaflet y OpenStreetMap; incluye búsqueda, filtrado y fichas individuales con enlace oficial.
- No hay valores recientes publicados: `datos/lecturas.json` está vacío. El botón **Cargar últimos datos publicados** únicamente lo relee y no crea ni dispara automatizaciones.
- Se ha comprobado que PGTEC documenta entidades CHJ por NGSI-LD, pero sus conectores exigen autorización para consultas: https://pgtec-vrain.github.io/data_sources/metadata_datasources/siah_datasource/. NO se emplean claves secretas en el navegador.
- No se hacen solicitudes automatizadas a páginas del SAIH protegidas ni se usan datos sin fecha como actuales.

## Esquema para futuro adaptador de lecturas

```json
{
  "updated_at_utc": "2026-12-19T13:00:00Z",
  "source": "CHJ SAIH / PGTEC - fuente y permiso verificados",
  "readings": {
    "CODIGO_DE_VARIABLE": {
      "value": 1.23,
      "measured_at_utc": "2026-12-19T12:50:00Z"
    }
  }
}
```

Solo mostrar valores cuyo timestamp esté a menos de 90 minutos de la hora actual, y solo si el snapshot global también está dentro de ese plazo. Las unidades se toman del catálogo de estaciones: hm³, m³/s, l/m². El ejemplo es **un contrato de datos ilustrativo**, no una lectura real. Para producción, validar identificadores, unidades, derechos de acceso y calidad antes de publicar JSON.

## Actualización o siguientes pasos

1. Confirmar API/permiso de la CHJ o credenciales de PGTEC mediante un servidor de confianza (nunca exponer tokens en páginas de GitHub).
2. Crear un adaptador bajo demanda, con caché/rate-limit, que publique lecturas con fechas y procedencia verificada; no activar ninguna GitHub Action recurrente sin revisión.
3. Sustituir geolocalizaciones auxiliares por catálogo oficial actualizado, validar códigos y eliminar las estaciones que ya no estén operativas.
4. Si se incorporan umbrales, usar exclusivamente umbrales oficiales por estación. No clasificar riesgos por colores de tipo.

**Aviso:** este visor no es un sistema oficial de alerta hidrológica y no sustituye al SAIH CHJ ni a las indicaciones de Protección Civil.

## Parte semanal CHJ integrado (19/12/2026)

- Los **21 embalses del catálogo geográfico** se vinculan por nombre normalizado al parte semanal oficial CHJ; alias contrastados `Sitjar → SICHAR` y `Tous → TOUS-LA RIBERA`. El PDF oficial contiene 30 embalses, de los que 21 están geolocalizados en nuestro catálogo.
- Los valores de `datos/embalses_semanales.json` incluyen fecha del parte, volumen embalsado y capacidad en hm³, porcentaje, variación respecto a la semana previa y enlace al PDF original. Son **mediciones semanales, NO SAIH tiempo real**.
- Fuente: https://www.chj.es/es-es/medioambiente/estadoembalses/Paginas/Estadoembalses.aspx. La CHJ publica partes con datos de cada lunes a las 08:00, normalmente con actualización semanal.
- El XML `https://www.chj.es/reutilizacion/estadoEmbalses.xml` sigue accesible, pero su listado de documentos se quedó en 2017, por lo que NO se usa para escoger el parte reciente.
- La recuperación usa una convención de URLs oficial contrastada con partes de 2026, prueba los tres últimos lunes, valida fecha impresa en el PDF, al menos 18 embalses, coherencia volumen-capacidad-porcentaje y conserva el JSON previo si falla.
- Importación solo con **GitHub Actions manual (`workflow_dispatch`)**: `.github/workflows/actualizar-embalses-chj-manual.yml`. No tiene cron; el botón de la web solo relee JSON publicado.
- Los datos de caudal y lluvia **no están conectados a tiempo real**: pendiente de acceso autorizado a la API NGSI-LD de PGTEC/CHJ o un servicio público probado y reutilizable.
- No usar este visor como alerta de avenidas. Para emergencias comprobar información oficial.
