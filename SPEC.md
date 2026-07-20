# Proyecto "NiditoAmor" — App de finanzas en pareja (PWA + AWS serverless)

## Contexto

Somos Mau (ing. en sistemas, experiencia con AWS Lambda y DynamoDB) y Dayana "Daya" (ing. mecánica), pareja de 22 años en Saltillo, Coahuila, MX. Nos vamos a mudar juntos y hoy administramos todo en un Excel llamado "plan_mudanza_mau_daya.xlsx". Queremos migrar la operación diaria a una PWA para que **la app sea el centro de mando** (el Excel queda como respaldo/análisis vía export CSV).

**Principio de diseño #1:** capturar un gasto debe tomar menos de 10 segundos desde el celular en el estacionamiento del súper. La app la usará mucho Daya, que no es de sistemas: cero fricción, botones grandes, textos claros en español, nada de jerga técnica en la UI.

**Principio de diseño #2:** todo el código comentado en español, con nombres de variables descriptivos. Yo (Mau) voy a mantener y ajustar este código: prioriza claridad sobre clever.

## Producto — pantallas

1. **Captura (home):** botones grandes por categoría frecuente (Comida, Salidas, Transporte, Otro…), teclado numérico para el monto, toggle ¿Quién pagó? (Mau / Daya / Ambos), campo de nota opcional, tipo Ingreso/Egreso. Al guardar: confirmación visual instantánea (optimistic UI) aunque no haya red. Arriba del teclado, mostrar contexto útil: "Comida este mes: $2,340 de $3,800 presupuestados" según la categoría seleccionada.
2. **Stats (dashboard):** replica los KPIs del Excel (definidos abajo): burn rate, runway, avance al colchón, tasa de ahorro, renta/ingreso, real vs plan por categoría y por mes con semáforos ✓/⚠. Gráfica simple de gasto mensual por categoría.
3. **Ahorro (cajitas):** espejo de nuestras cajitas de Nu. Tres cajitas: "Colchón mudanza", "Fondo de emergencia", "Muebles/equipo depa", cada una con meta, ahorrado, % avance, falta, y ritmo semanal necesario. Botón "congelé dinero" para registrar depósitos.
4. **Ajustes:** ingresos mensuales de cada quien (de aquí sale el reparto proporcional), porcentajes de la regla de presupuesto (editables), metas de cajitas, semanas restantes para la mudanza, y botón **Exportar CSV** (descarga todos los movimientos en formato compatible con la hoja "Registro" del Excel: Fecha, Mes, Tipo, Categoría, Quién, Monto, Nota).

## Modelo de datos (calcado del Excel)

**Categorías de egreso:** Renta, Servicios, Comida, Transporte, Salidas, Personal/Imprevistos, Mudanza, Otro egreso.
**Categorías de ingreso:** Sueldo, Beca, Otro ingreso.
**Cajitas:** Colchón mudanza, Fondo de emergencia, Muebles/equipo depa.

**Entidades:**
- `Movimiento`: { id, fecha (ISO), tipo: "Ingreso"|"Egreso", categoria, quien: "Mau"|"Daya"|"Ambos", monto (centavos, entero — nunca floats para dinero), nota?, creadoPor, creadoEn }
- `Congelado` (depósito a cajita): { id, fecha, cajita, quien, monto, nota? }
- `Config` (singleton): { ingresoMau, ingresoDaya, reglaPresupuesto: {categoria: porcentaje}, metasCajitas: {cajita: monto}, semanasParaMudanza }

**Valores iniciales de la regla de presupuesto** (suman 100%): Vivienda/Renta 32%, Servicios 8%, Comida 20%, Transporte 7%, Salidas 8%, Ahorro/patrimonio 15%, Fondo de emergencia 5%, Personal/Imprevistos 5%.

**DynamoDB:** diseño single-table. Sugerencia: PK=`PAREJA#nidito`, SK=`MOV#<fecha>#<id>` / `CONG#<fecha>#<id>` / `CONFIG`. Queries principales: movimientos por rango de fechas, congelados por cajita. GSI solo si de verdad hace falta. Documenta el access pattern en el README.

## Lógica de negocio (debe quedar idéntica al Excel)

- **Reparto proporcional:** % aportación de cada quien = su ingreso / ingreso total. NO es 50-50. Si Mau gana $12,000 y Daya $7,000, Mau aporta 63.2% de los gastos. Mostrar en Stats "este mes a Mau le tocaban $X y puso $Y" usando el campo `quien` de los movimientos.
- **Presupuesto mensual por categoría** = porcentaje de la regla × ingreso total.
- **Real vs Plan:** por mes y categoría, sumar egresos reales vs presupuesto; delta y estado ("✓ En plan" si real ≤ plan, "⚠ Excedido" si no, "—" sin datos).
- **KPIs:**
  - Burn rate = promedio mensual de egresos (solo meses con movimientos).
  - Runway = ahorro total congelado / burn rate (en meses).
  - Avance al colchón = ahorrado en "Colchón mudanza" / meta.
  - Tasa de ahorro = total congelado / total ingresos del periodo.
  - Renta/ingreso = gasto real en Renta / ingreso real; alerta si > 32%.
  - Ritmo semanal necesario por cajita = (meta − ahorrado) / semanasParaMudanza.
- Toda esta lógica va en un módulo puro y testeado (`calculos.ts` o similar), compartido o duplicado con tests entre front y back — sin dependencias de AWS, para poder ajustar fórmulas fácil.

## Arquitectura

- **Frontend:** React + Vite + Python. PWA real: manifest.json (nombre "Nidito de Amor", ícono, standalone), service worker con estrategia offline-first y **cola de sincronización**: si no hay red, el movimiento se guarda en IndexedDB y se sube cuando regrese la conexión (esto es requisito, no nice-to-have). Instalable/anclable en Android.
- **Backend:** AWS Lambda (Node 20 + Python, mismo lenguaje en todo el stack) detrás de API Gateway HTTP API. Endpoints: `POST /movimientos`, `GET /movimientos?desde&hasta`, `DELETE /movimientos/{id}`, `POST /congelados`, `GET /congelados`, `GET /resumen` (KPIs + real-vs-plan precalculados), `GET /config`, `PUT /config`, `GET /export.csv`.
- **Auth:** Amazon Cognito user pool, **registro público deshabilitado**. Dos usuarios creados por seed/consola (Mau y Daya). JWT authorizer en API Gateway. En el frontend, login simple que recuerde sesión (refresh tokens) — que Daya no tenga que loguearse cada semana. Como no he usado Cognito, comenta especialmente bien esta parte y documenta en el README cómo crear/resetear usuarios.
- **IaC:** AWS CDK en Python. Todo reproducible: `cdk deploy` levanta tabla, lambdas, API, Cognito, hosting.
- **Hosting:** S3 + CloudFront con dominio custom `nidito.mauvaldes.dev` (certificado en ACM us-east-1; documenta los registros DNS que debo crear, mi DNS puede no estar en Route53). Deja el dominio como variable de config por si luego compramos uno propio para los dos.
- **CI/CD:** GitHub Actions. Pipeline: lint + tests → build front → `cdk deploy` (backend) → sync a S3 + invalidación CloudFront. Deploy automático en push a `main`. Credenciales AWS vía OIDC (sin access keys guardadas).
- **Costos:** todo debe caber en free tier de AWS para 2 usuarios (~300 requests/mes). Nada de NAT gateways, RDS, ni servicios con costo fijo.

## Migración desde el Excel

Script `seed/importar-csv.ts` que lee un CSV con las columnas de la hoja "Registro" (Fecha, Tipo, Categoría, Quién, Monto, Nota) y otro de congelados, y los inserta en DynamoDB. Así cargo el histórico una sola vez y de ahí en adelante todo vive en la app.

## Calidad y entregables

- Monorepo: `/frontend`, `/backend`, `/infra`, `/seed`. README.md en español con: arquitectura, cómo correr local, cómo deployar, cómo crear usuarios en Cognito, access patterns de Dynamo, y cómo exportar/importar CSV.
- Tests unitarios de TODO el módulo de cálculos (reparto proporcional, KPIs, real-vs-plan) — son las fórmulas del Excel y no pueden estar mal.
- Comentarios en español en todo el código.
- UI en español mexicano, tono cálido (es nuestra app de pareja, se llama "Nidito de Amor" — puede tener personalidad, sin sacrificar claridad).
- Mobile-first: se usa 95% desde el celular.

## Plan de ataque (trabaja por fases, confirma al final de cada una)

1. **Fase 1 — Núcleo local:** monorepo, módulo `calculos` con tests, frontend con pantalla de Captura y Stats usando datos mock en IndexedDB. Que la app ya se sienta bien sin tocar AWS.
2. **Fase 2 — Backend:** CDK con Dynamo + Lambdas + API Gateway (sin auth aún), conectar frontend, cola de sincronización offline.
3. **Fase 3 — Auth:** Cognito, JWT authorizer, login en frontend, seed de los 2 usuarios.
4. **Fase 4 — Producción:** dominio + CloudFront + ACM, GitHub Actions con OIDC, export CSV, script de importación del histórico.
5. **Fase 5 — Pulido:** pantalla de Ahorro/cajitas, Ajustes, PWA install prompt, íconos.

Antes de escribir código, muéstrame la estructura del monorepo y el esquema exacto de la tabla Dynamo para validarlos. Si algo de esta spec te parece mala idea técnicamente, dímelo con argumentos antes de implementarlo — prefiero discutirlo a que lo hagas por obedecer.# Proyecto "Nidito de Amor" — App de finanzas en pareja (PWA + AWS serverless)

## Contexto

Somos Mau (ing. en sistemas, experiencia con AWS Lambda y DynamoDB) y Dayana "Daya" (ing. mecánica), pareja de 22 años en Saltillo, Coahuila, MX. Nos vamos a mudar juntos y hoy administramos todo en un Excel llamado "plan_mudanza_mau_daya.xlsx". Queremos migrar la operación diaria a una PWA para que **la app sea el centro de mando** (el Excel queda como respaldo/análisis vía export CSV).

**Principio de diseño #1:** capturar un gasto debe tomar menos de 10 segundos desde el celular en el estacionamiento del súper. La app la usará mucho Daya, que no es de sistemas: cero fricción, botones grandes, textos claros en español, nada de jerga técnica en la UI.

**Principio de diseño #2:** todo el código comentado en español, con nombres de variables descriptivos. Yo (Mau) voy a mantener y ajustar este código: prioriza claridad sobre clever.

## Producto — pantallas

1. **Captura (home):** botones grandes por categoría frecuente (Comida, Salidas, Transporte, Otro…), teclado numérico para el monto, toggle ¿Quién pagó? (Mau / Daya / Ambos), campo de nota opcional, tipo Ingreso/Egreso. Al guardar: confirmación visual instantánea (optimistic UI) aunque no haya red. Arriba del teclado, mostrar contexto útil: "Comida este mes: $2,340 de $3,800 presupuestados" según la categoría seleccionada.
2. **Stats (dashboard):** replica los KPIs del Excel (definidos abajo): burn rate, runway, avance al colchón, tasa de ahorro, renta/ingreso, real vs plan por categoría y por mes con semáforos ✓/⚠. Gráfica simple de gasto mensual por categoría.
3. **Ahorro (cajitas):** espejo de nuestras cajitas de Nu. Tres cajitas: "Colchón mudanza", "Fondo de emergencia", "Muebles/equipo depa", cada una con meta, ahorrado, % avance, falta, y ritmo semanal necesario. Botón "congelé dinero" para registrar depósitos.
4. **Ajustes:** ingresos mensuales de cada quien (de aquí sale el reparto proporcional), porcentajes de la regla de presupuesto (editables), metas de cajitas, semanas restantes para la mudanza, y botón **Exportar CSV** (descarga todos los movimientos en formato compatible con la hoja "Registro" del Excel: Fecha, Mes, Tipo, Categoría, Quién, Monto, Nota).

## Modelo de datos (calcado del Excel)

**Categorías de egreso:** Renta, Servicios, Comida, Transporte, Salidas, Personal/Imprevistos, Mudanza, Otro egreso.
**Categorías de ingreso:** Sueldo, Beca, Otro ingreso.
**Cajitas:** Colchón mudanza, Fondo de emergencia, Muebles/equipo depa.

**Entidades:**
- `Movimiento`: { id, fecha (ISO), tipo: "Ingreso"|"Egreso", categoria, quien: "Mau"|"Daya"|"Ambos", monto (centavos, entero — nunca floats para dinero), nota?, creadoPor, creadoEn }
- `Congelado` (depósito a cajita): { id, fecha, cajita, quien, monto, nota? }
- `Config` (singleton): { ingresoMau, ingresoDaya, reglaPresupuesto: {categoria: porcentaje}, metasCajitas: {cajita: monto}, semanasParaMudanza }

**Valores iniciales de la regla de presupuesto** (suman 100%): Vivienda/Renta 32%, Servicios 8%, Comida 20%, Transporte 7%, Salidas 8%, Ahorro/patrimonio 15%, Fondo de emergencia 5%, Personal/Imprevistos 5%.

**DynamoDB:** diseño single-table. Sugerencia: PK=`PAREJA#nidito`, SK=`MOV#<fecha>#<id>` / `CONG#<fecha>#<id>` / `CONFIG`. Queries principales: movimientos por rango de fechas, congelados por cajita. GSI solo si de verdad hace falta. Documenta el access pattern en el README.

## Lógica de negocio (debe quedar idéntica al Excel)

- **Reparto proporcional:** % aportación de cada quien = su ingreso / ingreso total. NO es 50-50. Si Mau gana $12,000 y Daya $7,000, Mau aporta 63.2% de los gastos. Mostrar en Stats "este mes a Mau le tocaban $X y puso $Y" usando el campo `quien` de los movimientos.
- **Presupuesto mensual por categoría** = porcentaje de la regla × ingreso total.
- **Real vs Plan:** por mes y categoría, sumar egresos reales vs presupuesto; delta y estado ("✓ En plan" si real ≤ plan, "⚠ Excedido" si no, "—" sin datos).
- **KPIs:**
  - Burn rate = promedio mensual de egresos (solo meses con movimientos).
  - Runway = ahorro total congelado / burn rate (en meses).
  - Avance al colchón = ahorrado en "Colchón mudanza" / meta.
  - Tasa de ahorro = total congelado / total ingresos del periodo.
  - Renta/ingreso = gasto real en Renta / ingreso real; alerta si > 32%.
  - Ritmo semanal necesario por cajita = (meta − ahorrado) / semanasParaMudanza.
- Toda esta lógica va en un módulo puro y testeado (`calculos.ts` o similar), compartido o duplicado con tests entre front y back — sin dependencias de AWS, para poder ajustar fórmulas fácil.

## Arquitectura

- **Frontend:** React + Vite + TypeScript. PWA real: manifest.json (nombre "Nidito de Amor", ícono, standalone), service worker con estrategia offline-first y **cola de sincronización**: si no hay red, el movimiento se guarda en IndexedDB y se sube cuando regrese la conexión (esto es requisito, no nice-to-have). Instalable/anclable en Android. Hospedado en Vercel con dominio custom `nidito.mauvaldes.dev`.
- **Backend:** AWS Lambda (Python 3.12) detrás de API Gateway HTTP API. Endpoints: `POST /movimientos`, `GET /movimientos?desde&hasta`, `DELETE /movimientos/{id}`, `POST /congelados`, `GET /congelados`, `GET /resumen` (KPIs + real-vs-plan + costo estimado de la app precalculados), `GET /config`, `PUT /config`, `GET /export.csv`. CORS habilitado para `nidito.mauvaldes.dev`.
- **Auth:** Amazon Cognito user pool, **registro público deshabilitado**. Dos usuarios creados por seed/consola (Mau y Daya). JWT authorizer en API Gateway. En el frontend, login simple que recuerde sesión (refresh tokens) — que Daya no tenga que loguearse cada semana.
- **IaC:** AWS CDK en Python. Todo reproducible: `cdk deploy` levanta tabla Dynamo, Lambdas, API Gateway, Cognito.
- **Costo de la app:** Lambda cacheada (EventBridge, una consulta diaria a Cost Explorer) guarda en Dynamo cuánto costamos al mes; mostrar en Stats. Estimado real: ~$0.30/mes por las queries. Con 2 usuarios en free tier, nos sale gratis casi siempre.
- **CI/CD:** GitHub Actions. Pipeline: lint + tests → `cdk deploy` (backend). Frontend se auto-deploya en Vercel en cada push a `main`. Credenciales AWS vía OIDC (sin access keys guardadas).
- **Costos:** todo debe caber en free tier de AWS para 2 usuarios (~300 requests/mes, ~5GB de datos en Dynamo). Nada de NAT gateways, RDS, ni servicios con costo fijo.

## Migración desde el Excel

Script `seed/importar-csv.ts` que lee un CSV con las columnas de la hoja "Registro" (Fecha, Tipo, Categoría, Quién, Monto, Nota) y otro de congelados, y los inserta en DynamoDB. Así cargo el histórico una sola vez y de ahí en adelante todo vive en la app.

## Calidad y entregables

- Monorepo: `/frontend`, `/backend`, `/infra`, `/seed`. README.md en español con: arquitectura, cómo correr local, cómo deployar, cómo crear usuarios en Cognito, access patterns de Dynamo, y cómo exportar/importar CSV.
- Tests unitarios de TODO el módulo de cálculos (reparto proporcional, KPIs, real-vs-plan) — son las fórmulas del Excel y no pueden estar mal.
- Comentarios en español en todo el código.
- UI en español mexicano, tono cálido (es nuestra app de pareja, se llama "NiditoAmor" — puede tener personalidad, sin sacrificar claridad).
- Mobile-first: se usa 95% desde el celular.

## Plan de ataque (trabaja por fases, confirma al final de cada una)

1. **Fase 1 — Núcleo local:** monorepo, módulo `calculos` con tests, frontend con pantalla de Captura y Stats usando datos mock en IndexedDB. Que la app ya se sienta bien sin tocar AWS.
2. **Fase 2 — Backend:** CDK con Dynamo + Lambdas + API Gateway (sin auth aún), conectar frontend, cola de sincronización offline.
3. **Fase 3 — Auth:** Cognito, JWT authorizer, login en frontend, seed de los 2 usuarios.
4. **Fase 4 — Producción:** dominio + CloudFront + ACM, GitHub Actions con OIDC, export CSV, script de importación del histórico.
5. **Fase 5 — Pulido:** pantalla de Ahorro/cajitas, Ajustes, PWA install prompt, íconos.

Antes de escribir código, muéstrame la estructura del monorepo y el esquema exacto de la tabla Dynamo para validarlos. Si algo de esta spec te parece mala idea técnicamente, dímelo con argumentos antes de implementarlo — prefiero discutirlo a que lo hagas por obedecer.