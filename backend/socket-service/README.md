# Servidor TCP / Socket - Servicio de Asignación de Pedidos

Documentación técnica y especificaciones de diseño para el servidor TCP nativo en Node.js encargada del flujo de ofertas y asignación en tiempo real a repartidores.

---

## 1. Decisiones de Diseño y Arquitectura

* **Protocolo Base:** TCP Nativo utilizando el módulo `net` de Node.js.
* **Formato de Mensajes:** JSON delimitado por salto de línea (`\n`) — *JSON Lines (ndjson)*.
* **Tiempo de Respuesta / Expiración de Ofertas:**
  * **Entorno de Desarrollo:** 30 segundos.
  * **Entorno de Producción:** 60 segundos.
* **Estrategia de Asignación:**
  * Las ofertas se transmiten simultáneamente a los **3 repartidores** más cercanos/disponibles.
  * **Concurrencia (First-Come, First-Served):** El primer repartidor que confirme la aceptación del pedido obtiene la asignación.
  * **Concurrencia y Atomicidad:** Aunque el servidor TCP coordina la recepción de respuestas, el `Delivery Service` ejecuta la confirmación mediante una **operación atómica** en base de datos para prevenir asignaciones duplicadas (race conditions).
* **Manejo de Reintentos:**
  * Si ningún repartidor acepta la oferta dentro del tiempo límite, el sistema notifica el evento `OFFER_EXPIRED` y habilita al cliente para solicitar una nueva búsqueda.

---

## 2. Gestión de Estados del Repartidor

Para evitar colisiones entre el estado físico de la red y la lógica de negocio, se separan los siguientes flag y estados:

| Propiedad | Tipo | Descripción |
| :--- | :--- | :--- |
| `connected` | `Boolean` | Indica si el repartidor mantiene un socket TCP/WebSocket activo con el servidor. |
| `available` | `Boolean` | Indica si el repartidor ha activado su disponibilidad para recibir nuevas ofertas. |
| `busy` | `Boolean` | Indica si el repartidor se encuentra atendiendo una entrega asignada en curso. |

> **Nota sobre Coordenadas:** Es indispensable diferenciar la ubicación geográfica actual del repartidor (`driver_location`: `lat`, `lng`) de las coordenadas de destino del pedido (`delivery_destination`: `lat`, `lng`).

---

## 3. Catálogo de Eventos TCP

### Matriz de Eventos

| Evento | Dirección | Descripción / Función |
| :--- | :--- | :--- |
| `NEW_ORDER` | `Order` → `TCP` | Notifica la creación de un nuevo pedido para iniciar el proceso de búsqueda. |
| `DRIVER_AVAILABLE` | `WebSocket` → `TCP` | Registra a un repartidor en estado disponible para recibir pedidos. |
| `DRIVER_UNAVAILABLE` | `WebSocket` → `TCP` | Retira la disponibilidad del repartidor. |
| `OFFER_ORDER` | `TCP` → `WebSocket` | Transmite la oferta del pedido a los repartidores seleccionados. |
| `ACCEPT_OFFER` | `WebSocket` → `TCP` | El repartidor acepta la oferta entrante. |
| `REJECT_OFFER` | `WebSocket` → `TCP` | El repartidor rechaza la oferta de manera explícita. |
| `OFFER_EXPIRED` | `TCP` → `WebSocket` | Notifica que el tiempo de la oferta ha finalizado sin aceptación. |
| `ORDER_ASSIGNED` | `TCP` → `WebSocket` | Confirma la asignación exitosa del pedido a un repartidor específico. |