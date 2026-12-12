import 'dotenv/config';

const required = (name) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`La variable crítica ${name} no está configurada.`);
  return value;
};

const optional = (name, fallback = '') => process.env[name]?.trim() || fallback;

export const env = {
  serviceName: process.env.SERVICE_NAME || 'auth-service',
  port: Number(process.env.PORT) || 3003,
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),

  // OAuth 2.0 con Google (opcional: sin CLIENT_ID/SECRET el botón responde "no configurado")
  frontendUrl: optional('FRONTEND_URL', 'http://localhost:5173').replace(/\/+$/, ''),
  google: {
    clientId: optional('GOOGLE_CLIENT_ID'),
    clientSecret: optional('GOOGLE_CLIENT_SECRET'),
    callbackUrl: optional(
      'GOOGLE_CALLBACK_URL',
      `http://localhost:${Number(process.env.PORT) || 3003}/api/auth/google/callback`
    ),
  },
  // Firma el "state" de OAuth (protección CSRF). Si falta, se usa JWT_SECRET.
  sessionSecret: optional('SESSION_SECRET') || required('JWT_SECRET'),
};
