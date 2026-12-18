# MetVlc 6.9.7 · Complemento vertical AROME 2,5 km en modo HD

La opción independiente **AROME HD 1,3 km** mantiene T2m/HR2m, viento, rachas, precipitación, DPV calculado y **CAPE nativo** de su fuente HD (0,01°, 48h). Ante la ausencia actual de niveles isobáricos HD en las distribuciones públicas Open-Meteo y Météo-France, el usuario ha solicitado volver a disponer de las variables de altura y los diagnósticos de AROME 2,5 km, **siempre identificados como complemento y sin fusionar índices**:

- T850, T500, HR700, CIN y LI, Skew-T y hodógrafa: exclusivamente del **perfil AROME France 2,5 km** consultado por separado, con alineación horaria, sin utilizar GFS como sustituto. Si el perfil 2,5 km falla, las curvas e índices de altura quedan sin datos; **CAPE HD y variables de superficie HD permanecen intactos**.
- CIN y LI se calculan con T/HR y perfil de presión de AROME 2,5 km y con la elevación de la malla vertical 2,5 km (no con la elevación de la malla HD). Los valores de CAPE nativos de HD **no se recalculan ni sustituyen** al extraer CIN/LI.
- La **PBL nativa** de AROME 2,5 km no está disponible en Open-Meteo: dos consultas directas a \`/v1/meteofrance\` y \`/v1/forecast\` con \`models=meteofrance_arome_france0025&hourly=boundary_layer_height\` devolvieron 48 valores \`null\`.
- Para disponer de un gráfico PBL sin inventar datos del proveedor, en modo HD se ofrece una **estimación orientativa de PBL mediante Richardson volumétrico (RiB crítico = 0,25)** a partir de temperatura, humedad, viento y geopotenciales nativos del perfil AROME 2,5 km. Requiere niveles de altura baja suficientes y cruce válido del umbral; si no, valor \`null\`. No es la PBL calculada nativamente por AROME, ni una observación, ni una salida oficial. La discretización vertical limita su fiabilidad, especialmente de noche, en estabilidad y zonas de relieve.
- En la gráfica de temperatura de modo HD se muestra por defecto **T2m HD** para conservar la fuente principal; T850 y T500 de 2,5 km son activables desde leyenda. HR2m HD visible, HR700 de 2,5 km activable. Todos los títulos de series incluyen fuente/resolución.
- Los otros modos (AROME 2,5 km y comparativa GFS/ECMWF/ICON-EU) conservan sus fuentes originales. La alternativa oficial de Météo-France por GRIB/API no ofrece, en los productos 0,01° publicados, un paquete isobárico completo HD para reemplazar estas series.

## Historial

# MetVlc 6.9.6 · Inestabilidad estrictamente AROME HD en modo HD

## Verificación y límites de datos

La comprobación real del **5 de diciembre de 2026** en València con Open-Meteo \`/v1/meteofrance?models=meteofrance_arome_france_hd&hourly=cape\` devolvió **47 de 48 horas** de CAPE nativo válido. En consecuencia:

- En modo **AROME HD**, CAPE se solicita **directamente** al modelo \`meteofrance_arome_france_hd\` junto a las variables de superficie, siempre a 0,01° (~1,3 km nominal). Se muestra su fuente como AROME HD y se recalcula el máximo diario a partir de sus horas nativas, sin mezclar resoluciones ni rellenar horas faltantes.
- **CIN y LI: sin datos en HD.** Su cálculo requiere perfiles termodinámicos isobáricos suficientes; los paquetes públicos AROME 0,01° consultados no incluyen isobaras. Por eso las gráficas indican la ausencia de datos HD y **nunca** usan CIN/LI derivados de AROME 2,5 km, GFS, ECMWF o ICON.
- **T850, T500, HR700, PBL y Skew-T/hodógrafa en modo HD:** no se publican como campos completos de HD para nuestro visor; no se utilizan ni presentan niveles de AROME 2,5 km ni de GFS como HD. Se muestra «sin datos» y se conservan las gráficas del resto de opciones.
- **Otros modos sin cambios:** Globales (GFS, ECMWF, ICON-EU) y AROME 2,5 km conservan el CAPE nativo de AROME 2,5 km, CIN/LI calculados desde su perfil, y demás funcionalidades.
- **DPV de HD:** sigue calculándose exclusivamente con T2m/HR2m de HD en la misma hora. Ningún cambio en combustibles, índices de vegetación ni FWI.
- El proveedor oficial Météo-France distribuye la malla HD 0,01° principalmente mediante paquetes **SP1, SP2, SP3 y HP1**, con superficie, CAPE y niveles de altura de hasta 100 m; la publicación **no proporciona actualmente** la serie completa a 850/700/500 hPa necesaria para reproducir diagnósticos termodinámicos de alta resolución.
- No se crea un backend WCS/GRIB de 0,01° sin verificar que el proveedor realmente ofrece isobaras HD, ni se solicita/almacena ninguna credencial. Si en el futuro se publica un producto vertical HD completo, se estudiará su procesamiento por coordenadas y su integración con el Skew-T.

Fuentes técnicas: API Météo-France; documentación Open-Meteo (AROME HD sin niveles de presión); datos Météo-France 0,01° (SP2 incluye CAPE; paquetes abiertos sin perfiles isobáricos).

## Historial

# MetVlc 6.9.5 · AROME HD 1,3 km como tercera opción independiente

## Selector y procedencia por campo

El selector tiene **tres opciones**, sin cambiar la opción por defecto: «Comparativa GFS/ECMWF/ICON-EU», «AROME 2,5 km» y **«AROME HD 1,3 km (48 h)»**. Météo-France define AROME HD como producto de 1,3 km; la malla publicada por Open-Meteo es ~0,01° (aprox. 1,5 km).

- Fuente AROME HD auténtica: **\`https://api.open-meteo.com/v1/meteofrance\`**, identificador **\`meteofrance_arome_france_hd\`**, 48 horas, *sin* fallback a la opción seamless ni a ARPEGE.
- **AROME HD:** T2m, HR2m, punto de rocío, viento y dirección a 10 m, rachas y precipitación horaria; valores actuales, máximos y mínimos y acumulados diarios. **DPV calculado exclusivamente con la T2m y HR2m originales de AROME HD para la misma hora**.
- **AROME 2,5 km:** T850, T500, HR700, perfil vertical/Skew-T/hodógrafa y CAPE nativo, CIN y LI derivados del perfil. El diagnóstico vertical utiliza la elevación de la malla de AROME 2,5 km. Los datos se alinean por fecha y hora sin imputación desde GFS/ECMWF.
- En **AROME HD**, por defecto se muestra **T2m** en la gráfica térmica (HD nativo); T850 y T500 pueden activarse desde la leyenda y llevan la etiqueta AROME 2,5 km. HR2m de HD es visible por defecto; HR700 de AROME 2,5 km está inicialmente oculta.
- La gráfica de viento, rachas, precipitación, avisos de coincidencia, resumen, tablas diarias y nocturnas y flechas utilizan las variables superficiales nativas de HD. Los avisos meteorológicos son orientativos, no el peligro oficial de AEMET.
- En la opción **AROME 2,5 km** anterior se conservan su fuente, series y cálculos; en el modo global se mantienen GFS/ECMWF/ICON-EU, con el DPV original de AROME 2,5 km. No se altera ninguna capa de vegetación ni FFMC/DMC/DC.
- Si la respuesta de HD no incluye temperatura, humedad, viento, rachas o precipitación numéricos, se indica que no hay datos válidos para las coordenadas seleccionadas, **sin sustituir silenciosamente los valores por los de otro modelo**.
- **Validación real** de la petición completa a Open-Meteo con València, Gandia y Barx: 48 horas y todas las variables horarias exigidas en los tres puntos. Pruebas independientes validan el selector, URLs, ausencia de CAPE nativo HD y asociación explícita a AROME 2,5 km del perfil. La documentación oficial confirma que HD carece de niveles de presión.
- Los límites de la API pública, sus condiciones de uso y el origen del modelo deben conservarse en cualquier redistribución o crecimiento de tráfico.

## Historial

# MetVlc 6.9.4 · Incorporación de ICON-EU del DWD

## Tres pronósticos independientes en el modo de comparación

- El selector **sigue teniendo solamente dos opciones**: «Comparativa · GFS + ECMWF + ICON-EU» y «AROME 2,5 km».
- ICON-EU tiene una resolución nominal aproximada de **6,5 km**, con actualizaciones del DWD cada 3 horas y hasta **5 días**. Fuente: API de Open-Meteo para ICON, ruta \`/v1/dwd-icon\` con \`models=dwd_icon_eu\`, no ICON Global ni ICON Seamless.
- Las gráficas horarias superponen GFS (línea continua), ECMWF IFS 0,25° (línea discontinua) e ICON-EU (línea punteada). Comparten color por variable: T a 2 m, 850 hPa y 500 hPa, HR a 2 m y 700 hPa, viento y rachas a 10 m. Por defecto siguen visibles solo **T850** y **HR2m** en sus respectivas gráficas, ahora con tres curvas.
- La precipitación se muestra mediante tres barras comparativas por hora. La tarjeta de acumulados de 24 horas y los avisos de coincidencia consideran ICON como un modelo **separado**, sin fusionar sus valores con GFS o ECMWF.
- Si el usuario selecciona un plazo mayor de 5 días, **ICON-EU termina en su propio horizonte**. Las horas sin pronóstico quedan como \`null\` y no se rellenan con ICON Global, GFS ni ECMWF. Las curvas GFS/ECMWF continúan hasta su propio plazo. Open-Meteo interpola algunos campos ICON tras ~78 horas (datos nativos cada tres horas), por lo que la resolución temporal efectiva no es siempre horaria a cinco días.
- Si ICON no está disponible, los gráficos de GFS y ECMWF se mantienen y se muestra aviso de la fuente faltante; no se sustituye un modelo por otro.
- El resumen operativo, la dirección del viento y otras variables no comparativas continúan con GFS como referencia en este modo. **DPV e inestabilidad permanecen exclusivamente en AROME** según la versión 6.9.3. No se modifican los índices forestales, las observaciones ni los perfiles Skew-T y hodógrafa.
- Las pruebas automáticas verifican las tres consultas, la alineación por fecha/hora local, horizonte ICON de cinco días, líneas punteadas, lluvia y avisos. Prueba externa puntual separada con detección de HTTP 429 del proveedor.
- **Licencias:** código abierto de ICON y acceso a los datos vía Open-Meteo no implican permisos ilimitados de uso de la API. Comprobar condiciones aplicables para usos comerciales o de alto tráfico.

## Historial

# MetVlc 6.9.3 · Umbrales meteorológicos configurables y coincidencias

## Implementación

- Franjas de fondo de baja opacidad para **HR a 2 m**: atención <30 % y muy seca <20 %. No se aplica esa clasificación a la HR a 700 hPa.
- **Viento a 10 m**: bandas para viento sostenido ≥25 y ≥40 km/h; las rachas se señalan aparte mediante líneas discontinuas ≥40 y ≥60 km/h, para no mezclar los dos conceptos.
- **DPV AROME**: franjas ≥2 y ≥3 kPa, siempre calculado con T2m y HR2m del AROME nativo y solo en el horizonte de AROME.
- **Temperatura a 2 m**: franjas ≥30 y ≥35 °C, visibles al ocultar las curvas T850. Si T850 está activada conserva prioridad la clasificación térmica 20/24/28 °C ya existente; no se confunden ambos niveles.
- Control «Mostrar franjas» activo por defecto. Panel plegable para modificar los diez umbrales exploratorios durante la sesión, con comprobación de rangos y del orden; las franjas se actualizan sin solicitar nuevos pronósticos ni alterar CAPE/CIN/LI.
- **Precipitación**: GFS/ECMWF siguen comparándose mediante barras; se incluye un resumen de acumulados de las próximas 24 horas por modelo. La ausencia de lluvia NO se convierte automáticamente en alerta.
- **Coincidencia orientativa a 48 h**: por cada modelo y hora, cuenta los tres grupos T2m ≥30 °C, HR2m <30 %, y viento sostenido ≥25 km/h **o** rachas ≥40 km/h. Indica número de horas con dos/tres factores coincidentes por modelo y primera hora detectada. GFS y ECMWF NO se combinan entre sí. El DPV AROME aparece como dato adicional independiente, no se mezcla en el cálculo de las coincidencias GFS/ECMWF.
- Los límites son referencias de **atención meteorológica exploratoria**, no umbrales oficiales para declarar peligro forestal, ni sustituyen el IPIF de AEMET, las condiciones de los combustibles, los FFMC/DMC/DC o la información operativa de protección civil.
- Se preservan Skew-T, CAPE nativo AROME, CIN/LI, PBL, observaciones, visor NDVI/NDMI y los códigos FFMC/DMC/DC.

## Historial

# Meteogramas MetVlc · v6.9.2

## Franjas térmicas a 850 hPa

- Se añaden **bandas de fondo discretas solo a la gráfica de temperatura de 850 hPa**: 20–24 °C (aire cálido), 24–28 °C (muy cálido) y ≥28 °C (excepcionalmente cálido). Son rangos **orientativos y configurables**, no umbrales meteorológicos oficiales ni una detección de masas saharianas.
- Las bandas aparecen únicamente mientras alguna de las curvas de T850 permanezca visible. Si se desmarcan ambas curvas de T850 desde la leyenda, desaparecen para que no se interpreten como umbrales de T2m o T500.
- Se muestran los máximos previstos de T850 por modelo (GFS, ECMWF o AROME) y se advierte expresamente que **temperatura alta no demuestra origen sahariano**. Para identificarlo haría falta estudiar el flujo de aire, la evolución y las anomalías térmicas estacionales, y preferiblemente trayectorias.
- Los niveles de 20/24/28 °C se han elegido como referencias gráficas exploratorias para episodios muy cálidos, no como una clasificación validada para todas las estaciones en la provincia de Valencia. AEMET caracteriza masas cálidas en 850 hPa y compara extremos con climatologías por mes y hora; para una identificación objetiva se necesita calibración.
- Ningún cambio en las otras gráficas, los modelos disponibles, los cálculos de inestabilidad, el DPV AROME, los índices forestales o las observaciones.

## Historial

# Meteogramas MetVlc · v6.9.1

## Visibilidad de series, lluvia comparativa y DPV AROME

- En **Globales (GFS + ECMWF)**: de las 6 líneas de temperatura se muestran por defecto solo las dos de **850 hPa**. Las de 2 m y 500 hPa están disponibles en la leyenda, inicialmente desmarcadas.
- En humedad, se muestran por defecto las dos líneas de **HR a 2 m**; las de 700 hPa permanecen inicialmente desmarcadas. El mismo criterio se aplica cuando se selecciona AROME (una sola línea visible por variable inicial).
- La **precipitación horaria** también es comparativa, con barras GFS y ECMWF agrupadas para cada hora; en el modo AROME se muestra solo su precipitación. No se inventan datos si falta alguna de las fuentes.
- El **DPV** se calcula exclusivamente desde la temperatura y la humedad relativa a 2 m del modelo **AROME France 2,5 km**, mediante la expresión de presión de vapor de saturación, en kPa. Tanto el gráfico como la tarjeta de resumen, el informe, la tabla diaria y la tabla nocturna utilizan este DPV; **no** el de GFS o ECMWF. Se recorta el gráfico a las horas de AROME disponibles (máximo 48 h) aunque el período global seleccionado sea más largo. No se rellenan valores posteriores, ni se convierten datos vacíos en ceros.
- Observaciones meteorológicas de estaciones y otras gráficas siguen usando sus fuentes propias. **No se alteran** CAPE, CIN, LI, PBL, Skew-T, hodógrafa, vegetación o códigos FFMC/DMC/DC.
- La comparativa global sigue usando GFS y ECMWF IFS 0,25° (~25 km) para niveles de presión. Las leyendas permiten activar cualquiera de las series ocultas.

## Historial

# Meteogramas MetVlc · v6.9.0

## Selector simplificado y comparación meteorológica

- **Modelos globales GFS + ECMWF** (modo predeterminado): dos fuentes distintas, en el mismo gráfico y alineadas por hora. GFS se dibuja continuo y ECMWF discontinuo; el color identifica variable o nivel.
- Temperatura: **2 m, 850 hPa y 500 hPa** (6 curvas cuando están disponibles).
- Humedad relativa: **2 m y 700 hPa** (4 curvas).
- Viento: **10 m y rachas** (4 curvas).
- Datos GFS: NOAA GFS seamless. Datos ECMWF: **IFS 0,25° (aprox. 25 km)**, porque se comprobó que la salida `ecmwf_ifs` de 9 km devolvía `null` en los niveles de presión requeridos (5/12/2026). Los valores no se extrapolan ni se sustituyen con GFS.
- **AROME France 2,5 km** como segunda y única opción del selector (48 horas máximo), sin prolongación mediante ARPEGE. Las curvas de presión se toman de su propio perfil.
- El resumen operativo, la precipitación, el DPV y la dirección del viento usan GFS como referencia en modo global; AROME en su modo.
- **Inestabilidad intacta**: CAPE nativo AROME, CIN y LI calculados con el perfil AROME, PBL y gráficos Skew-T/hodógrafa conservados. No se recalculan a partir de las dos curvas globales.
- Se preservan las tarjetas de vegetación y combustibles, y las observaciones AEMET/SiAR.
- Pruebas automáticas de respuesta horaria de los modelos y de estructura/leyendas de Chart.js.

## Historial

# Meteogramas MetVlc · v6.8.4

Cambios principales:
- El gráfico 5.1 CAPE usa exclusivamente el CAPE nativo de AROME France 2,5 km.
- Se elimina del meteograma la línea comparativa de SBCAPE calculado por MetVlc.
- El SBCAPE calculado se conserva dentro del Skew-T como diagnóstico de la parcela superficial.
- CIN y Lifted Index continúan calculándose a partir del perfil AROME.
- El resumen diario de CAPE máximo utiliza ahora también el CAPE nativo AROME.
- El eje X de CAPE, CIN y LI continúa limitado al intervalo real con datos AROME.
- En el Skew-T, las marcas del eje vertical muestran simultáneamente presión y altura aproximada sobre el terreno: `hPa` + `m AGL`.
- Las líneas diagnósticas LCL/NCL, LFC/NCA, EL/NE, CCL/NCC, nivel de 0 °C y PBL muestran también `hPa` + `m AGL` cuando la altura está disponible.
- Las tarjetas de niveles termodinámicos mantienen ambas unidades.
- Se mantienen AEMET + SiAR, el selector de modelos sin ICON y el resto de funciones de v6.8.3.

Sube a GitHub Pages: `index.html`, `app-v684.js`, `estilos-v684.css`, `README.md`.
Mantén tus carpetas `datos/`, `scripts/` y `.github/` actuales.
