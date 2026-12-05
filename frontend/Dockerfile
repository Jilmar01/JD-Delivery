# Frontend en modo desarrollo (Vite): el proxy de /api y /deliveries-api de vite.config.js
# reenvía a los servicios del backend usando los nombres de Docker Compose.
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
