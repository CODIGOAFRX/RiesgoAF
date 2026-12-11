# RiesgoAF

[Abrir la demo](https://www.pedrogomez.dev/proyecto/riesgoaf/) · [Ver el recorrido en vídeo](ejemplos/riesgoaf-3d.mp4) · [Informe de ejemplo](ejemplos/informe.pdf)

¿Qué posiciones explican las mayores pérdidas de una cartera? RiesgoAF simula 50.000 escenarios, estima el valor en riesgo (VaR) y desglosa el Expected Shortfall por posición. Permite introducir una cartera de hasta 40 activos y probar movimientos de bolsa, tipos, dólar y oro.

![Distribución de pérdidas y ganancias en 3D](ejemplos/recorrido.png)

## Un motor Java, dos formas de ejecutarlo

- **Demo pública.** Cloudflare Workers sirve los archivos. [TeaVM](https://teavm.org/docs/tooling/maven.html) compila el motor de Java 21 a JavaScript. Cada pestaña lo ejecuta en un Web Worker independiente. Los datos del CSV y de la cartera se quedan en el navegador.
- **Aplicación local.** Spring Boot expone la API HTTP y sirve la misma interfaz. Ambas versiones comparten el modelo, la simulación, el cálculo de escenarios y la validación del CSV.

Para generar los archivos de la demo con un JDK 21 y Maven, ejecuta `mvn -f cloud/pom.xml process-classes`. Para probar el Worker, ejecuta `npx wrangler dev --local --port 8793` desde la raíz y abre [la ruta local](http://127.0.0.1:8793/proyecto/riesgoaf/). El archivo de configuración incluye las rutas de producción de pedrogomez.dev.

## Inicio con Spring Boot

En Windows, abre **iniciar.cmd** y entra en [RiesgoAF](http://127.0.0.1:8791/). El servidor solo escucha en tu equipo. Con el JAR generado basta un entorno de ejecución Java 21. Si falta el JAR, el lanzador intenta compilarlo con un JDK 21 y Maven.

Para compilar y ejecutar desde el directorio del proyecto

```powershell
mvn package
java -jar target/riesgoaf-1.0.0.jar
```

Para detener esa instancia, pulsa Ctrl+C en la terminal en la que se ejecuta. Si el puerto ya está ocupado, puedes añadir `--server.port=8792` al comando de Java y ajustar la URL.

## Un recorrido de un minuto

En **Valor de cartera**, escribe por ejemplo `25.000,50` y pulsa **Aplicar** o Intro. Java reparte el importe entre las posiciones según su peso y asigna los céntimos sobrantes por orden de mayor resto. Para cambiar el reparto, edita cada posición en la tabla.

La distribución 3D se construye en 50 lotes de 1.000 escenarios. Java calcula cada lote a petición del navegador. La velocidad regula la frecuencia de las peticiones. **Pausar** las detiene y **Completar** calcula todo lo pendiente en una petición, conservando las estimaciones intermedias. Los resultados son provisionales hasta llegar a 50.000.

Arrastra **Explorar lotes** para inspeccionar las estimaciones anteriores. **Ver final** recupera los resultados completos. El CSV de riesgo incluye la semilla y el número de escenarios.

## Recorrido 3D

Cada fila de la superficie representa un lote. Para obtenerla se resta el histograma anterior del actual y se agrupan los 100 intervalos en 25. La posición horizontal representa pérdidas y ganancias en euros, la altura representa frecuencia y el coral marca la región por debajo del umbral de pérdidas. La proyección en perspectiva y la interpolación suavizan la transición entre filas. Los indicadores usan los resultados originales de Java.

Arrastra para girar o usa las flechas. Al desplazar la página, la cámara cambia de ángulo. En **Explorar 3D**, usa la rueda o desliza en vertical para recorrer los lotes. La barra espaciadora controla la reproducción. El botón **Grabar vídeo** genera un recorrido de unos 12 segundos en el navegador (1280 × 720, WebM o MP4 según compatibilidad). El vídeo incluye el valor de la cartera y las estimaciones de riesgo. La grabación necesita una pestaña visible y un navegador compatible con MediaRecorder y captureStream.

## Análisis de la cartera

1. **Resumen**. Compara el peso de SPX con su aporte al Expected Shortfall. El trazo vertical es el peso sobre la cartera. La barra azul muestra la parte de la pérdida media de la cola atribuible a la posición. Una contribución verde y negativa compensa parte de la pérdida.
2. Cambia la confianza del 95 % al 99 %. Se pasa de promediar los 2.500 peores resultados a los 500 peores de las mismas simulaciones. Usa el horizonte para cambiar el número de sesiones.
3. **Escenarios**. Selecciona 2022 o modifica los cuatro factores de forma independiente. La tabla separa el movimiento del activo y el de su divisa. En el escenario de caída conjunta, el oro sube en dólares y pierde valor expresado en euros.
4. **Correlaciones**. Selecciona dos posiciones para ver su coeficiente. Se calcula a partir de los supuestos del modelo.
5. Exporta el informe mediante el diálogo de impresión del navegador, guarda las posiciones en CSV para otra sesión o descarga los resultados con sus parámetros.

## Datos y límites

Todos los valores se introducen en euros, incluso para posiciones expuestas al dólar. Las posiciones son largas, sin apalancamiento ni derivados. La aplicación calcula en memoria y no guarda los archivos. Al recargar se vuelve al ejemplo. Conserva una copia mediante **Exportar** si quieres reutilizar los cambios.

[Plantilla CSV](src/main/resources/static/cartera.csv) en UTF-8. Separador de columnas por coma, punto decimal y sin separadores de miles ni comillas. Se exige el orden de columnas de la plantilla. Cada código debe ser único.

| Campo | Contenido |
|---|---|
| codigo | Entre 1 y 16 caracteres, en mayúsculas, cifras, punto, guion o guion bajo |
| nombre | Nombre de la posición, sin comas |
| tipo | EQUITY, BOND, GOLD o CASH |
| divisa | EUR o USD según la exposición sin cubrir |
| valor_eur | Valor de mercado positivo en euros, hasta dos decimales |
| exposicion | Beta de 0 a 3 para bolsa, duración de más de 0 a 40 años para bonos, 1 para oro y 0 para efectivo |
| vol_propia_pct | Volatilidad anual específica entre 0 y 80 en puntos porcentuales, 0 para efectivo |

## Modelo cuantitativo

El [motor Java](src/main/java/dev/pedrogomez/riesgoaf/RiskEngine.java) separa las hipótesis de riesgo de los escenarios instantáneos. Los parámetros son didácticos. No se estiman con cotizaciones actuales ni se pretende dar recomendaciones de inversión.

El ejemplo arranca con la semilla 721031. **Repetir** conserva la semilla para reproducir los resultados. **Volver a simular** genera una nueva muestra de 50.000 escenarios. El vector común de cuatro normales estándar independientes se transforma en factores correlacionados con las siguientes cargas. Cada fila tiene norma uno. El producto de la matriz por su traspuesta da una matriz de correlación semidefinida positiva.

| Factor | Escala anual | Z1 | Z2 | Z3 | Z4 |
|---|---:|---:|---:|---:|---:|
| Índice | 18 % | 1 | 0 | 0 | 0 |
| Cambio de tipos | 100 pb | 0,20 | √0,96 | 0 | 0 |
| USD en EUR | 9 % | −0,20 | 0,10 | √0,95 | 0 |
| Oro | 16 % | −0,10 | −0,28 | −0,20 | √0,8716 |

A cada posición se le asigna su carga en bolsa según beta, en tipos según duración negativa, o en oro según su tipo. Se añade exposición al dólar cuando procede. Cada posición tiene un término normal independiente de volatilidad propia con semilla derivada de su código. Modificar el código cambia esa serie. No se estima volatilidad específica en efectivo.

Con t = sesiones / 252 y b como vector de cargas de una posición, el rendimiento simulado es exp(√t · b·Z − t · ||b||² / 2) − 1. El ajuste fija el retorno aritmético esperado en cero. La volatilidad anual de la cartera es la raíz de la varianza linealizada con los pesos iniciales. La correlación entre dos rentabilidades logarítmicas se obtiene normalizando su covarianza. Para volatilidad nula no está definida.

El VaR usa el cuantil empírico de las pérdidas por rango superior. El ES es la media de la fracción de resultados más adversa según la confianza elegida. Las contribuciones usan exactamente esas mismas simulaciones de cartera. Los importes de entrada se validan con BigDecimal y el cálculo estadístico usa doble precisión. El redondeo de presentación puede producir pequeñas diferencias.

**Escenarios** aplica (1 + variación de bolsa) elevado a la beta, exp(−duración × variación de tipos en decimal), o el rendimiento directo del oro. Después se aplica el cambio de divisa al nuevo valor. El efecto cruzado se atribuye a la divisa. No se modelan cupones, impagos, costes, saltos, liquidez o variaciones de correlación. La sensibilidad de un bono se aproxima con duración constante.

### Referencias históricas

Los dos años son aproximaciones que trasladan movimientos anuales a las posiciones actuales de una vez. No reconstruyen una trayectoria ni el rendimiento real de cada activo.

| Año | S&P 500 sin dividendos | Cambio del rendimiento del Tesoro EE. UU. a 10 años | USD en EUR aprox. | Oro en USD |
|---|---:|---:|---:|---:|
| 2020 | +16,26 % | −100 pb | −8,27 % | +24,6 % |
| 2022 | −19,44 % | +237 pb | +6,27 % | +0,4 % |

El índice y los rendimientos de deuda proceden de [S&P Dow Jones Indices](https://www.spglobal.com/spdji/en/documents/commentary/market-attributes-us-equities-202308.pdf). La variación de la divisa se aproxima con (1 + retorno del oro en EUR) / (1 + retorno del oro en USD) − 1 a partir de los retornos redondeados del World Gold Council para [2020](https://www.gold.org/goldhub/research/outlook-2021) y [2022](https://www.gold.org/goldhub/research/gold-market-commentary-december-2022). El ejercicio de estrés sigue el principio de revalorar posiciones ante una perturbación de factores descrito en la [guía de RiskMetrics](https://www.msci.com/resources/research/technical_documentation/RMGuide.pdf).

## API y comprobaciones

| Método | Entrada | Salida |
|---|---|---|
| POST /api/import | CSV como text/plain UTF-8 | Posiciones validadas |
| POST /api/runs | JSON con portfolio, seed y capital opcional en euros | Identificador, objetivo, cartera ajustada y primer lote |
| POST /api/runs/{id} | Parámetros offset (casos ya procesados) y finish (opcional) | Análisis acumulado tras el siguiente lote o todos los restantes |
| DELETE /api/runs/{id} | Identificador | Cancela el cálculo y libera la memoria |
| POST /api/analysis | JSON con positions, days y confidence | VaR, ES, volatilidad, histograma, matriz y aportaciones |
| POST /api/stress | JSON con portfolio y shock, que contiene equity, usd y gold en porcentajes y rates en pb | Revaloración por posición y total |

La API de Spring Boot admite hasta seis simulaciones activas en memoria y descarta las inactivas tras cinco minutos. Al terminar libera la sesión. Si una pausa se prolonga y caduca la sesión, pulsa **Repetir**.

`mvn test` comprueba la equivalencia del cálculo por lotes con el directo, el reparto al céntimo, la referencia analítica lognormal, el tratamiento de divisas, el efectivo, la diversificación, la estabilidad, la validación del CSV y la reconciliación de las aportaciones. Para las pruebas de navegador, inicia el servicio en el puerto predeterminado, instala Chrome y ejecuta

```powershell
npm install --no-save --package-lock=false playwright-core@1.62.1
node test/browser.cjs
```

Con Spring Boot y Wrangler en marcha, configura `BASE_URL=http://127.0.0.1:8793/proyecto/riesgoaf/` y `COMPARE=1` antes de ejecutar el test del navegador. La prueba compara el VaR, el ES, la volatilidad, los 100 intervalos y las aportaciones por posición con la API Java. Con `VIDEO=1` comprueba también la descarga del vídeo.

La fuente Geist se distribuye con su [licencia OFL](src/main/resources/static/fonts/OFL-Geist.txt).
