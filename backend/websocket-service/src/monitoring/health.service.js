// Estado de cada microservicio: consulta su endpoint /health (o la conexión TCP
// en el caso de socket-service) y mide cuánto tarda en responder.

const TIEMPO_MAXIMO_MS = 2000;

export const createHealthService = ({ env, tcpClient }) => {
  const servicios = [
    { service: 'auth-service', url: `${env.authServiceUrl}/api/auth/health` },
    { service: 'order-service', url: `${env.orderServiceUrl}/api/orders/health` },
    { service: 'delivery-service', url: `${env.deliveryServiceUrl}/api/deliveries/health` },
    { service: 'notification-service', url: `${env.notificationServiceUrl}/api/notifications/health` }
  ];

  const consultar = async ({ service, url }) => {
    const inicio = performance.now();
    try {
      const respuesta = await fetch(url, { signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS) });
      return {
        service,
        up: respuesta.ok,
        latencyMs: Math.round(performance.now() - inicio),
        detail: respuesta.ok ? null : `HTTP ${respuesta.status}`
      };
    } catch (error) {
      return {
        service,
        up: false,
        latencyMs: null,
        detail: error.name === 'TimeoutError' ? 'Sin respuesta' : 'No disponible'
      };
    }
  };

  return {
    async estado() {
      const http = await Promise.all(servicios.map(consultar));
      return [
        ...http,
        {
          service: 'socket-service',
          up: tcpClient.isConnected(),
          latencyMs: null,
          detail: tcpClient.isConnected() ? null : 'Conexión TCP caída'
        },
        {
          service: 'websocket-service',
          up: true,
          latencyMs: 0,
          detail: `Activo hace ${Math.round(process.uptime() / 60)} min`
        }
      ];
    }
  };
};
