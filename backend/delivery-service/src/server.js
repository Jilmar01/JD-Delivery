import { httpLogger } from "./utils/http-logger.js";
import { logger, getLogSummary } from "./utils/logger.js";
import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import { prisma } from "./config/database.js";

import deliveryRoutes from "./routes/delivery.routes.js";
import defaultRoutes, { notFoundHandler } from "./routes/default.routes.js";

const app = express();

// Middlewares globales
app.use(express.json());
app.use(httpLogger);
// Resumen de logs por nivel (Lab 4)
app.get('/logs/resumen', (req, res) => res.json(getLogSummary()));
app.use(cors({ origin: true, credentials: true }));
app.use(defaultRoutes);

// Ruta principal
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    service: env.serviceName,
    message: "Microservicio de delivery funcionando",
  });
});

// Ruta entregas
app.use("/api/deliveries", deliveryRoutes);

app.use(notFoundHandler);

// Conexion con la base de datos
prisma.$connect()
  .then(() => logger.info("Conexión con PostgreSQL exitosa"))
  .catch((error) => logger.error("Error de conexión:", error.message));


// Iniciar el servidor en el puerto configurado.
app.listen(env.port, () => {
  console.log("-----------------------------------");
  console.log(`Servicio: ${env.serviceName}`);
  console.log(`Puerto: ${env.port}`);
  console.log(`URL: http://localhost:${env.port}`);
  console.log(`Health: http://localhost:${env.port}/api/deliveries/health`);
  logger.info(`Servicio ${env.serviceName} escuchando en el puerto ${env.port}`);
  console.log("-----------------------------------");
});
