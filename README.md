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

Requiere Docker Desktop instalado.

```powershell
.\run-docker.ps1             # (o doble clic en run-docker.bat) enciende Docker, levanta todo y abre la app
.\run-docker.ps1 -Logs       # logs de todos los contenedores en vivo
.\run-docker.ps1 -Detener    # apaga los contenedores (los datos se conservan)
.\run-docker.ps1 -Borrar     # apaga y borra la base de Docker (pide confirmación)
```

Levanta su propio PostgreSQL (puerto 5434, no usa el local), los 6 microservicios y el frontend. Las tablas se crean al arrancar cada servicio y el order-service carga el catálogo de productos. La primera vez se crean las cuentas `cliente`, `repartidor` y `admin` con una contraseña común que solicita el script; si ya existen, se conservan sin cambios. No se puede usar a la vez que `run.ps1`: usan los mismos puertos.

Sin el script: `docker compose up --build` y, cuando los servicios estén listos, crea las cuentas iniciales con una variable de entorno local:

```powershell
$env:INITIAL_USERS_PASSWORD = Read-Host 'Contrasena comun para las cuentas'
docker compose exec -T -e "INITIAL_USERS_PASSWORD=$env:INITIAL_USERS_PASSWORD" auth-service node scripts/usuarios.js crear-iniciales
```

También puedes definir `INITIAL_USERS_PASSWORD` antes de ejecutar `.\run-docker.ps1` o `.\run.ps1` para evitar que lo soliciten. Las cuentas iniciales son `cliente` (`cliente@jd-delivery.local`), `repartidor` (`repartidor@jd-delivery.local`) y `admin` (`admin@admin.com`). La contraseña no se guarda en el repositorio. Variables opcionales en un `.env` junto al compose: `POSTGRES_PASSWORD` y `JWT_SECRET`.

- Aplicación: http://localhost:5173

**Primera vez:** la descarga de imágenes y la construcción tardan unos minutos; las siguientes veces es rápido. El script pide una contraseña común para las tres cuentas iniciales. Estas cuentas son para desarrollo local; cambia su contraseña si el entorno deja de ser local.

**Uso diario**

- **Volver a levantar:** después de cambiar código, ejecutar `.\run-docker.ps1` otra vez. Reconstruye solo lo que cambió.
- **Al terminar:** `.\run-docker.ps1 -Detener`. Los contenedores siguen usando memoria aunque se cierre el navegador.
- **Datos:** se conservan al apagar la PC o detener los contenedores. Solo `-Borrar` los elimina.
- **Si Docker Desktop está cerrado:** el script lo abre solo.
- **Docker o `run.ps1`, no los dos a la vez:** usan los mismos puertos (5173, 3001–3004, 4321, 1234). Para cambiar, primero `-Detener`. El script avisa si encuentra los puertos ocupados.
- **Bases separadas:** Docker (puerto 5434) y el PostgreSQL local (`run.ps1`) no comparten datos.

**Ver la base de Docker**

El puerto 5434 es de PostgreSQL, no se abre en el navegador. Si se intenta, el log del contenedor muestra `invalid length of startup packet` y no es un error. Se usa DBeaver, pgAdmin o similar:

| Campo | Valor |
|---|---|
| Host / puerto | `localhost` / `5434` |
| Usuario / contraseña | `postgres` / `postgres` (o el `POSTGRES_PASSWORD` del `.env`) |
| Bases | `delivery_auth_db` (usuarios), `delivery_order_db` (pedidos y productos), `delivery_delivery_db` (entregas), `delivery_notification_db` |

Desde la terminal: `docker compose exec postgres psql -U postgres -d delivery_order_db`. Dentro, `\dt` lista las tablas y `\q` sale.

**Problemas comunes**

- **`no such host` al descargar imágenes:** Docker Desktop recién abierto todavía no tiene red, o hay una VPN/proxy de por medio. El script reintenta 3 veces; si sigue fallando, revisar internet o la VPN.
- **"Estos puertos están ocupados":** `run.ps1` u otro programa está usando los puertos. Hay que cerrarlo antes.
- **Ver qué pasa en un servicio:** `.\run-docker.ps1 -Logs`, o en Docker Desktop → Containers → el contenedor → Logs.

## Pedidos y dinero

- Los productos viven en la tabla `products` (order-service). El cliente manda solo `productId` y cantidad; el **precio sale de la base**, se guarda en `order_items` y se descuenta el **stock** (vuelve si el pedido se cancela).
- Cada pedido guarda `subtotal` (productos), `deliveryFee` (envío, para el repartidor), `commission` (ganancia de J&D) y `total = subtotal + envío`. Se configuran con `DELIVERY_FEE` (por defecto 1.50) y `COMMISSION_RATE` (por defecto 0.15 = 15 % de los productos).
- Pedidos antiguos (productos solo en las notas): `cd backend/order-service && npm run migrar-pedidos` los pasa a `order_items` y calcula su comisión. Se puede correr varias veces.

### Opción B: Windows sin Docker

Requiere Node.js y un PostgreSQL local.

```powershell
.\run.ps1              # (o doble clic en run.bat) instala lo que falte y abre una ventana por servicio
.\run.ps1 -InitDb      # solo si las bases están vacías: crea las tablas (no borra datos)
.\run.ps1 -Reconfigure # vuelve a pedir las credenciales de PostgreSQL
```

La primera vez pide usuario, contraseña, host y puerto de PostgreSQL y genera los `.env`. Las bases `delivery_*_db` las crea Prisma si no existen. Los scripts SQL de `backend/database/` sirven para crearlas a mano.

> El frontend usa el puerto fijo **5173**: el `websocket-service` solo acepta CORS desde `http://localhost:5173`. Si está ocupado, Vite falla en lugar de cambiar de puerto.

## Inicio de sesión con Google (OAuth 2.0)

El login tiene el botón **Continuar con Google**. Si es la primera vez, el usuario elige si su cuenta es de **cliente** o de **repartidor**; si el correo ya existe, entra con esa cuenta (y respeta si está desactivada).

1. En [Google Cloud Console](https://console.cloud.google.com/apis/credentials) crea un **ID de cliente OAuth** de tipo *Aplicación web*.
2. En **URI de redireccionamiento autorizados** agrega: `http://localhost:3003/api/auth/google/callback`
3. Completa en `backend/auth-service/.env`:

   | Variable | Valor |
   |---|---|
   | `GOOGLE_CLIENT_ID` | ID de cliente de Google |
   | `GOOGLE_CLIENT_SECRET` | Secreto de cliente de Google |
   | `SESSION_SECRET` | Texto largo y aleatorio (firma el `state` de OAuth) |
   | `GOOGLE_CALLBACK_URL` | Ya viene con `http://localhost:3003/api/auth/google/callback` |
   | `FRONTEND_URL` | Ya viene con `http://localhost:5173` |

4. Reinicia el auth-service. En Docker: `docker compose up -d auth-service` (Docker lee ese mismo `.env`).

Sin credenciales, el botón muestra "El inicio de sesión con Google no está configurado".

## Contraseñas olvidadas

No hay recuperación por correo: el **administrador** entra a **Usuarios → Cambiar contraseña** y asigna una nueva a un cliente o repartidor (puede generar una segura). La contraseña se guarda solo como **hash bcrypt**: nadie, ni el admin, puede ver la actual, y nunca se escribe en los logs.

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
