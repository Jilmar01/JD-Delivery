# J&D Delivery

J&D Delivery es un sistema distribuido de gestión de pedidos y entregas diseñado para optimizar la logística, el seguimiento en tiempo real y la escalabilidad operativa. 

Esta plataforma logística está construida sobre una arquitectura distribuida que garantiza alta disponibilidad y tolerancia a fallos en la gestión de envíos. El sistema coordina de manera eficiente el ciclo de vida completo de los pedidos, conectando los nodos de distribución con los repartidores y los clientes finales mediante comunicación en tiempo real.

## Características Principales

* **Procesamiento Asíncrono:** Capacidad para manejar picos de demanda y alto volumen de pedidos sin degradar el rendimiento del sistema.
* **Gestión Dinámica de Rutas:** Asignación inteligente de entregas basada en la ubicación actual y la disponibilidad de la flota de repartidores.
* **Sincronización en Tiempo Real:** Actualización constante de estados para mantener informados a todos los actores de la cadena logística (cliente final, repartidor y centro de distribución).
* **Alta Disponibilidad:** Arquitectura distribuida pensada para ser tolerante a fallos y mantener la continuidad del negocio.
* **Observabilidad:** Logs centralizados con winston/morgan y un panel de Monitoreo para el administrador (estado de servicios, gráficos y logs en vivo).

## Arquitectura

```mermaid
flowchart LR
    FE[Frontend React :5173] -->|HTTP| AUTH[auth-service :3003]
    FE -->|HTTP /api| ORDER[order-service :3001]
    FE -->|HTTP /deliveries-api| DELIV[delivery-service :3002]
    FE <-->|Socket.IO| WS[websocket-service :4321]

    ORDER -->|TCP NEW_ORDER / CANCEL_ORDER| SOCK[socket-service :1234]
    WS <-->|TCP persistente: ofertas, aceptaciones| SOCK
    WS -->|HTTP| ORDER
    WS -->|HTTP| DELIV

    AUTH --- DBA[(delivery_auth_db)]
    ORDER --- DBO[(delivery_order_db)]
    DELIV --- DBD[(delivery_delivery_db)]
    NOTIF[notification-service :3004] --- DBN[(delivery_notification_db)]
```

**Flujo de un pedido:** el cliente crea el pedido en `order-service`, que avisa por TCP al `socket-service`. Este elige a los 3 repartidores disponibles más cercanos y envía una oferta a cada uno a través del `websocket-service`. El primero que acepta se queda el pedido (asignación atómica); a los demás se les cancela la oferta. El `websocket-service` crea la entrega en `delivery-service` y notifica al cliente. Luego el repartidor actualiza el estado (en camino, entregado) y el cambio se sincroniza con `order-service`.

| Servicio | Puerto | Función | Base de datos |
|---|---:|---|---|
| frontend | 5173 | Portal de cliente, repartidor y administración | — |
| order-service | 3001 | Pedidos y productos | `delivery_order_db` |
| delivery-service | 3002 | Entregas e historial | `delivery_delivery_db` |
| auth-service | 3003 | Registro, login y JWT | `delivery_auth_db` |
| notification-service | 3004 | Notificaciones (aún no lo consume ningún servicio) | `delivery_notification_db` |
| websocket-service | 4321 | Tiempo real (Socket.IO) y puente con el socket-service | — |
| socket-service | 1234 (TCP) | Despacho de ofertas y asignación | — (en memoria) |

Los roles son `CUSTOMER`, `DELIVERY_PERSON` y `ADMIN`; todos los servicios REST validan el mismo JWT (`JWT_SECRET` compartido).

## Cómo ejecutarlo

### Opción A: Docker (todo con un comando)

Requiere Docker Desktop encendido.

```bash
docker compose up --build
```

Levanta PostgreSQL (las tablas se crean al arrancar cada servicio), los 6 microservicios y el frontend. Variables opcionales en un `.env` junto al compose: `POSTGRES_PASSWORD` y `JWT_SECRET`.

- Aplicación: http://localhost:5173

### Opción B: Windows sin Docker

Requiere Node.js y un PostgreSQL local.

```powershell
.\run.ps1              # (o doble clic en run.bat) instala lo que falte y abre una ventana por servicio
.\run.ps1 -InitDb      # solo si las bases están vacías: crea las tablas (no borra datos)
.\run.ps1 -Reconfigure # vuelve a pedir las credenciales de PostgreSQL
```

La primera vez pide usuario, contraseña, host y puerto de PostgreSQL y genera los `.env`. Las bases `delivery_*_db` las crea Prisma si no existen. Los scripts SQL de `backend/database/` sirven para crearlas a mano.

> El frontend usa el puerto fijo **5173**: el `websocket-service` solo acepta CORS desde `http://localhost:5173`. Si está ocupado, Vite falla en lugar de cambiar de puerto.

## Pruebas

```bash
cd backend/socket-service    && npm test   # cercanía, ofertas y asignación atómica
cd backend/delivery-service  && npm test   # autenticación y autorización por rol
cd backend/websocket-service && npm test   # JWT interno, Socket.IO y lectura/estadísticas de logs
```

## Logs y observabilidad (Lab 4)

Cada servicio escribe con winston en `logs/<servicio>/` (rotación diaria, `error.log` aparte) y registra las peticiones HTTP con morgan. Los servicios HTTP exponen `GET /logs/resumen` con la cantidad de entradas por nivel.

**Panel de Monitoreo** (menú *Monitoreo* del administrador): `websocket-service` lee la carpeta `logs/` de todos los servicios y ofrece, solo para ADMIN:

| Endpoint | Qué devuelve |
|---|---|
| `GET /api/monitoring/health` | Estado de cada servicio (responde o no, latencia) |
| `GET /api/monitoring/stats?minutes=60` | Logs por intervalo y nivel, errores y tiempo medio por servicio, respuestas HTTP por clase |
| `GET /api/monitoring/logs?service=&level=&q=&minutes=&limit=` | Logs filtrados, los más recientes primero |

Los logs nuevos llegan en vivo al panel por Socket.IO (evento `LOG_ENTRIES`).

## Equipo de Desarrollo

Este proyecto es construido de manera colaborativa por el equipo **J&D**:

* Jilmar
* Dario
* Joselyn
* Dereck
