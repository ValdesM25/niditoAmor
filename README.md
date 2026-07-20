# Nidito de Amor

App de finanzas en pareja para Mau y Daya. Ver `SPEC.md` para el detalle completo del producto, modelo de datos, lógica de negocio y arquitectura.

## Estructura del monorepo

- `frontend/` — React + Vite + TypeScript, PWA offline-first. Incluye el módulo puro `calculos` con la lógica de negocio (reparto proporcional, KPIs, real-vs-plan).
- `backend/` — Lambdas Python 3.12 detrás de API Gateway (Fase 2).
- `infra/` — AWS CDK en Python (Fase 2/3).
- `seed/` — Script de importación del histórico del Excel (Fase 4).

## Plan de ataque

Ver la sección "Plan de ataque" en `SPEC.md`. Estamos en **Fase 1 — Núcleo local**.

## Cómo correr local (Fase 1)

```bash
cd frontend
npm install
npm run dev      # levanta la app
npm test         # corre los tests del módulo calculos
```
