// Entregas en curso por repartidor: permite reenviar la ubicación del repartidor
// al cliente que espera su pedido (seguimiento en el mapa).

const activeByDriver = new Map();

export const setActiveDelivery = (driverId, delivery) => {
  activeByDriver.set(String(driverId), {
    customerId: String(delivery.customerId),
    orderId: Number(delivery.orderId),
    deliveryId: Number(delivery.deliveryId)
  });
};

export const getActiveDelivery = (driverId) => activeByDriver.get(String(driverId)) ?? null;

export const clearActiveDeliveryByDriver = (driverId) => {
  activeByDriver.delete(String(driverId));
};

export const clearActiveDeliveryByOrder = (orderId) => {
  for (const [driverId, delivery] of activeByDriver) {
    if (delivery.orderId === Number(orderId)) activeByDriver.delete(driverId);
  }
};
