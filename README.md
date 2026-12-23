<p align="center">
  <img src="frontend/public/icon.svg" width="88" alt="Ícono de Nidito de Amor: un nido tejido con un corazón adentro" />
</p>

<h1 align="center">Nidito de Amor</h1>
<p align="center"><strong>PWA de finanzas en pareja</strong> — reemplaza un Excel compartido por una app que se usa desde el celular, sin conexión, entre dos personas.</p>

<p align="center">
  <a href="https://nidito.mauvaldes.dev">nidito.mauvaldes.dev</a> · app privada, sin registro público (2 usuarios)
</p>

---

## Qué es y qué problema resuelve

Mau y Daya son pareja y se están mudando juntos. Hasta hace poco, sus finanzas compartidas vivían en un Excel (`plan_mudanza_mau_daya.xlsx`): había que abrirlo, encontrar la fila, escribir bien la fórmula. En la práctica eso significa que los gastos se anotan tarde, mal, o simplemente no se anotan — y una hoja de cálculo no vive en el estacionamiento del súper.

**Nidito de Amor** mueve esa operación diaria del Excel a una PWA instalable en el celular. No es una app genérica de "control de gastos": replica exactamente la lógica financiera que la pareja ya usaba (reparto de gastos proporcional al ingreso de cada quien, no 50/50; metas de ahorro por "cajitas"; real vs. plan por categoría) y le agrega lo que una hoja de cálculo no puede dar — capturar un gasto en menos de 10 segundos, sin red, y que le llegue al otro celular solo.

## Funcionalidades clave

- **Captura rápida** — teclado propio, categorías con color, y los gastos que más repiten se anotan con un solo toque. Guardado optimista, con o sin conexión.
- **Foto del ticket** — la foto se guarda con el gasto y Amazon Textract llena el monto, la fecha y el lugar.
- **¿Cómo vamos?** — reparto proporcional al ingreso: si Mau gana $12,000 y Daya $7,000, a Mau le toca el 63.2% de los gastos compartidos, no la mitad.
- **Sorpresas** — un gasto puede esconderse hasta cierta fecha: la otra persona solo ve el monto. Lo filtra el servidor, no la pantalla.
- **Reacciones y notitas** en cada gasto.
- **Metas y deseos** — cajitas con dibujo o foto que se van llenando, y una lista de citas, viajes y cosas que puede convertirse en cajita.
- **Mes a la vista** — lista, calendario pintado según el gasto, real vs. plan y un resumen mensual en historias.
- **Recibos** — cuáles vienen, cuándo vencen y pago con un toque.
- **Avisos al celular** — Web Push para recibos por vencer y para lo que anota la otra persona, cada quien elige cuáles.
- **Lista del súper con modo "comprando" en vivo** — dos celulares marcando la misma lista casi en tiempo real (polling cada 3 s, suficiente para 2 usuarios).
- **Categorías y cajitas editables** — nombre, ícono, color y porcentaje.
- **Sincronización multi-dispositivo offline-first** — cola de sincronización local: sin red, se guarda igual y se sube después; el otro celular jala los cambios en el siguiente sync.
- **Exportar a CSV** — compatible con la hoja de cálculo original.
- **PWA instalable**, tema claro y oscuro, atajos desde el ícono y botón "atrás" de Android.

## Capturas

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/registrar.png" width="100%" alt="Pantalla de captura de gastos" /><br /><sub>Registrar</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/inicio.png" width="100%" alt="Inicio: lo que queda del mes" /><br /><sub>Inicio</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/metas.png" width="100%" alt="Cajitas de ahorro con metas" /><br /><sub>Metas</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/calendario.png" width="100%" alt="Calendario de gasto" /><br /><sub>Calendario</sub></td>
  </tr>
</table>

## Stack

| Capa | Tecnología |
|---|---|
| **Frontend** | React 19 + TypeScript + Vite. PWA real (manifest + service worker), IndexedDB como base de datos local offline-first, CSS con sistema de tokens hecho a mano — sin Tailwind ni UI kit. Vitest para el módulo de lógica de negocio. |
| **Backend** | AWS Lambda (Python 3.12), un solo handler con router interno detrás de API Gateway HTTP API, sin dependencias externas más que `boto3` (ya incluido en el runtime). Un segundo Lambda en Node cifra y manda los avisos (Web Push, sin dependencias). |
| **Datos** | DynamoDB, diseño single-table — una pareja = una partition key, prefijos de sort key por tipo de entidad. Fotos en un bucket privado de S3. |
| **Auth** | Amazon Cognito, JWT authorizer en API Gateway. Registro público deshabilitado a propósito: siempre van a ser exactamente 2 usuarios. |
| **Infraestructura** | AWS CDK en Python — `cdk deploy` levanta todo (tabla, Lambda, API Gateway, Cognito) de forma reproducible. |
| **CI/CD** | GitHub Actions: lint + tests (frontend y backend) en cada push; si pasan, `cdk deploy` del backend vía OIDC, sin access keys guardadas. El frontend se auto-despliega en Vercel en cada push a `main`. |
| **Testing** | Vitest (frontend) y pytest + `moto` (backend, contra una tabla DynamoDB simulada — nunca toca AWS real). |
| **Costo** | Pensado para caber en el free tier de AWS con 2 usuarios reales: todo en `PAY_PER_REQUEST`, sin NAT gateways ni servicios de costo fijo. Real: unos centavos de dólar al mes, más ~US$0.01 por cada ticket que se lee con Textract. |

## Arquitectura del monorepo

```
frontend/   React + Vite + TS — PWA, IndexedDB, lógica de negocio pura y testeada
backend/    Lambda en Python — un solo handler con router interno
infra/      AWS CDK (Python) — toda la infraestructura como código
seed/       Script para migrar el histórico del Excel a DynamoDB (se corre una sola vez)
```

Cada carpeta tiene su propio README con el detalle técnico (cómo correr, cómo deployar, access patterns de DynamoDB, cómo crear usuarios en Cognito, etc.) — este README es la vista de arriba.

## Cómo correr local

```bash
cd frontend
npm install
npm run dev      # frontend solo, con IndexedDB local (sin backend)
npm test         # tests del módulo de cálculos
```

Para levantar el backend real (DynamoDB + Lambda + Cognito vía CDK) ve a [`infra/README.md`](infra/README.md).

---

<sub>Proyecto personal de Mau y Daya — pensado para 2 personas, no acepta registro público.</sub>
