# Informe de laboratorio: Manejo de Logs (Práctica 4)

**Asignatura:** Aplicaciones Distribuidas  **Proyecto:** J&D Delivery

> Plantilla: completa los datos del estudiante y pega las capturas donde se indica.

## Objetivos cumplidos

| Objetivo del laboratorio | Dónde está en el proyecto |
|---|---|
| Configurar Winston con distintos niveles | `backend/*/src/utils/logger.js` |
| Almacenar logs en archivos con rotación | `logs/<servicio>/application-YYYY-MM-DD.log` (diaria, gz, 20 MB, 10 días) |
| Integrar logs con una API Express | `backend/*/src/utils/http-logger.js` (morgan, nivel `http`) |
| Registrar errores globales y personalizados | `error.log` + `exceptionHandlers` / `rejectionHandlers` |
| Leer y analizar logs desde archivo | `getLogSummary()` en el logger |
| Endpoint de resumen (pregunta 1) | `GET /logs/resumen` en cada servicio HTTP |
| Observabilidad (extra) | `monitoring/`: Loki + Promtail + Grafana |

## Evidencias (agregar capturas)

1. Logs en consola y archivos de `logs/<servicio>/`.
2. Peticiones HTTP con nivel `HTTP`.
3. Respuesta de `GET http://localhost:3001/logs/resumen`, por ejemplo:
   `{ "archivo": "application-2026-12-05.log", "niveles": { "INFO": 3, "HTTP": 204 } }`
4. Dashboard "Logs de la aplicación" en Grafana (http://localhost:3030).

## Código fuente

Logger: `backend/socket-service/src/utils/logger.js` (misma copia en cada servicio). Middleware HTTP: `backend/auth-service/src/utils/http-logger.js`.

## Conclusiones

- Centralizar el logging con winston da un formato único (`timestamp [NIVEL]: mensaje`) en los 6 microservicios y permite filtrar por nivel y servicio en un entorno distribuido.
- Los logs ayudaron a detectar problemas reales durante el desarrollo: columnas faltantes en la base de delivery y errores de conexión entre servicios, que antes pasaban inadvertidos en consolas separadas.

## Recomendaciones

- Mantener los logs fuera del control de versiones (`logs/` está en `.gitignore`) y definir una retención acorde al espacio disponible.
- Propagar un identificador de correlación (por ejemplo el `dispatchId` o `orderId`) en todos los logs para seguir un pedido a través de los servicios.
