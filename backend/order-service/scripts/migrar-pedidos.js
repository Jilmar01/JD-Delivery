// Prepara la base del order-service a mano (lo mismo que hace el servicio al arrancar):
//   npm run migrar-pedidos
// Columnas nuevas, catálogo de productos y pedidos antiguos (productos de las notas a
// order_items, subtotal y comisión). Se puede correr varias veces: solo hace lo que falta.
import "dotenv/config";
import { prisma } from "../src/config/database.js";
import { prepararBase } from "../src/services/preparar-base.js";

prepararBase({ tasaComision: Number(process.env.COMMISSION_RATE ?? 0.15) })
  .then((r) => {
    console.log(`Índice único de productos: ${r.indice ? "listo" : r.aviso}`);
    console.log(`Productos creados: ${r.productosCreados}`);
    console.log(`Pedidos con productos pasados a order_items: ${r.conItems}`);
    console.log(`Pedidos con subtotal y comisión calculados: ${r.conDinero}`);
  })
  .catch((error) => {
    console.error("Error al preparar la base:", error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
