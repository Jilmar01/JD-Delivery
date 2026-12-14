import { httpLogger } from "./utils/http-logger.js";
import { logger, getLogSummary } from "./utils/logger.js";
import express from "express";
import cors from "cors";

import { env } from "./config/env.js";
import { prisma } from "./config/database.js";
import { prepararBase } from "./services/preparar-base.js";

// Rutas de Endpoints
import orderRoutes from "./routes/order.routes.js";
import productRoutes from "./routes/product.routes.js"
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
const allowedOrigins = new Set(env.frontendOrigins);

// Middlewares globales
app.use((req, res, next) => {
  const origin = req.headers.origin;

  if (!origin) {
    return next();
  }

  if (!allowedOrigins.has(origin)) {
    return res.status(403).json({
      success: false,
      message: "Origen no permitido",
    });
  }

  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Trace-ID");
  res.setHeader("Access-Control-Expose-Headers", "X-Trace-ID");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  return next();
});
app.use(defaultRoutes);

// Ruta principal
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    service: env.serviceName,
    message: "Microservicio de pedidos funcionando",
  });
});

// Ruta pedidos
app.use("/api/orders", orderRoutes);

// Ruta productos
app.use("/api/products", productRoutes);

app.use(notFoundHandler);

// Conexion con la base de datos
prisma.$connect()
  .then(async () => {
    logger.info("Conexión con PostgreSQL exitosa");

    // Deja la base lista aunque venga de una versión anterior: columnas nuevas,
    // catálogo de productos y pedidos antiguos. Solo hace lo que falta.
    try {
      const r = await prepararBase({ tasaComision: env.commissionRate });
      if (!r.indice) logger.warn(r.aviso);
      if (r.productosCreados) logger.info(`Catálogo: ${r.productosCreados} productos creados`);
      if (r.conItems || r.conDinero) {
        logger.info(`Pedidos antiguos actualizados: ${r.conItems} con productos, ${r.conDinero} con subtotal y comisión`);
      }
    } catch (error) {
      // Base sin tablas: hay que crearlas primero (run.ps1 -InitDb o Docker)
      logger.error("No se pudo preparar la base de pedidos. Si está vacía, crea las tablas con .\\run.ps1 -InitDb", {
        message: error.message.split("\n")[0],
      });
    }
  })
  .catch((error) => logger.error("Error de conexión:", error.message));

// Iniciar el servidor en el puerto configurado.
app.listen(env.port, () => {
  console.log("-----------------------------------");
  console.log(`Servicio: ${env.serviceName}`);
  console.log(`Puerto: ${env.port}`);
  console.log(`URL: http://localhost:${env.port}`);
  console.log(`Health: http://localhost:${env.port}/api/orders/health`);
  logger.info(`Servicio ${env.serviceName} escuchando en el puerto ${env.port}`);
  console.log("-----------------------------------");
});
