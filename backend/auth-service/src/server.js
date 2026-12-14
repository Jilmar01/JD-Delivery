import { httpLogger } from "./utils/http-logger.js";
import { logger, getLogSummary } from "./utils/logger.js";
import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import { prisma } from "./config/database.js";

// Rutas de Endpoints
import authRoutes from "./routes/auth.routes.js";
import registerRoutes from "./routes/register.routes.js";
import usersRoutes from "./routes/users.routes.js";
import googleRoutes from "./routes/google.routes.js";
import defaultRoutes, { notFoundHandler } from "./routes/default.routes.js";
import { traceContext } from "./middleware/trace-context.js";

const app = express();

// Middlewares globales
app.use(traceContext);
app.use((req, res, next) => {
  logger.event("info", {
    event: "http.request.started",
    trace_id: req.traceId,
    method: req.method,
    path: req.path
  });
  return next();
});
app.use(httpLogger);
app.use(express.json());
// Resumen de logs por nivel (Lab 4)
app.get('/logs/resumen', (req, res) => res.json(getLogSummary()));
app.use(cors({
  origin: true,
  credentials: true,
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Trace-ID'],
  exposedHeaders: ['X-Trace-ID']
}));
app.use(defaultRoutes);

// Ruta principal
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    service: env.serviceName,
    message: "Microservicio de autenticacion funcionando",
  });
});

// Ruta autenticación
app.use("/api/auth", authRoutes);
app.use("/api/auth", registerRoutes);
app.use("/api/auth", usersRoutes);
app.use("/api/auth", googleRoutes);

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
  console.log(`Health: http://localhost:${env.port}/api/auth/health`);
  logger.info(`Servicio ${env.serviceName} escuchando en el puerto ${env.port}`);
  console.log("-----------------------------------");
});
