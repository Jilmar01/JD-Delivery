import { env } from "../config/env.js";

// Modelo de negocio de J&D Delivery:
//   - El cliente paga los productos (subtotal) + el costo de envío.
//   - J&D gana una comisión: un porcentaje del subtotal de productos.
//   - El costo de envío es para el repartidor.
// Ambos valores se configuran con DELIVERY_FEE y COMMISSION_RATE.

const centavos = (valor) => Math.round(Number(valor) * 100);

export const obtenerTarifas = () => ({
  costoEnvio: env.deliveryFee,
  comision: env.commissionRate,
});

/**
 * Reparte el dinero de un pedido a partir del subtotal de productos (en centavos).
 * Devuelve montos en centavos: { subtotal, deliveryFee, commission, total }.
 */
export const calcularDinero = (subtotalCentavos, { conEnvio = true } = {}) => {
  const deliveryFee = conEnvio ? centavos(env.deliveryFee) : 0;
  const commission = Math.round(subtotalCentavos * env.commissionRate);
  return {
    subtotal: subtotalCentavos,
    deliveryFee,
    commission,
    total: subtotalCentavos + deliveryFee,
  };
};

export const aDecimal = (centavosValor) => (centavosValor / 100).toFixed(2);
