import 'dotenv/config';

const required = (name) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`La variable crítica ${name} no está configurada.`);
  return value;
};

const numeroNoNegativo = (name, defecto) => {
  const texto = process.env[name]?.trim();
  if (!texto) return defecto;
  const valor = Number(texto);
  if (!Number.isFinite(valor) || valor < 0) throw new Error(`La variable ${name} debe ser un número mayor o igual a 0.`);
  return valor;
};

export const env = {
  serviceName: process.env.SERVICE_NAME || 'order-service',
  port: Number(process.env.PORT) || 3001,
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  frontendOrigins: (process.env.FRONTEND_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  socketServiceUrl: required('SOCKET_SERVICE_URL'),
  // Dinero del pedido: costo de envío (para el repartidor) y comisión de J&D sobre los productos
  deliveryFee: numeroNoNegativo('DELIVERY_FEE', 1.5),
  commissionRate: numeroNoNegativo('COMMISSION_RATE', 0.15)
};
