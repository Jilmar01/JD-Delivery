# Observabilidad (Lab 4)

Cada microservicio escribe sus logs con winston en `JD-Delivery/logs/<servicio>/`:

- `application-YYYY-MM-DD.log`: todo (error, warn, info, http, debug). Rotación diaria, gz, 20 MB, 10 días.
- `error.log`: solo errores y excepciones no controladas.

Formato: `2026-12-05T20:44:16.852Z [INFO]: mensaje`. Las peticiones HTTP se registran con morgan (nivel `HTTP`).

## Ver los logs en Grafana

```bash
cd monitoring
docker compose up -d
```

- Grafana: http://localhost:3030 (admin / admin), dashboard **Logs de la aplicación**
- Loki: http://localhost:3100

Promtail lee `logs/*/application-*.log` y etiqueta cada línea con `level` y `service`.
Ejemplos en Grafana (Explore): `{job="app", service="order-service", level="ERROR"}`

## Resumen por nivel

Cada servicio HTTP expone `GET /logs/resumen` (ej. http://localhost:3001/logs/resumen):

```json
{ "archivo": "application-2026-12-05.log", "niveles": { "INFO": 5, "HTTP": 120, "ERROR": 2 } }
```
