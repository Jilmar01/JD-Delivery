# Imagen única para todos los microservicios del backend.
# Se construye con:  docker build --build-arg SERVICE=order-service -f backend/Dockerfile backend
FROM node:22-slim

# Prisma necesita openssl para su motor de consultas.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

ARG SERVICE
ENV NODE_ENV=production
WORKDIR /app/${SERVICE}

# Se instalan también las devDependencies: el CLI de prisma se usa al arrancar.
COPY ${SERVICE}/package*.json ./
RUN npm ci --no-audit --no-fund

COPY ${SERVICE}/ ./
RUN if [ -f prisma/schema.prisma ]; then npx prisma generate; fi

# Servicios con base de datos: crea/sincroniza las tablas desde schema.prisma y arranca.
# (db push no borra datos: si hubiera un cambio destructivo, falla en lugar de aplicarlo.)
CMD ["sh", "-c", "if [ -f prisma/schema.prisma ]; then npx prisma db push --skip-generate; fi && exec node src/server.js"]
