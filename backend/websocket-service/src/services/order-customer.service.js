import { createInternalHeaders } from './jwt.service.js';

// Consulta (con caché) qué cliente hizo cada pedido, para mostrar su nombre al repartidor.
export const createOrderCustomerService = (env) => {
  const customerByOrder = new Map();

  const getCustomerId = async (orderId) => {
    const key = Number(orderId);
    if (!Number.isSafeInteger(key) || key <= 0) return undefined;
    if (customerByOrder.has(key)) return customerByOrder.get(key);

    try {
      const response = await fetch(`${env.orderServiceUrl}/api/orders/${key}`, {
        headers: createInternalHeaders()
      });
      const result = await response.json().catch(() => null);
      const customerId = result?.data?.customerId;

      if (response.ok && customerId != null) {
        customerByOrder.set(key, String(customerId));
        return String(customerId);
      }
    } catch {
      // Sin dato del cliente: el mensaje se envía igual, solo sin su nombre.
    }

    return undefined;
  };

  return { getCustomerId };
};
