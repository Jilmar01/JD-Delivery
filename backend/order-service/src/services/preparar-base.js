// Deja la base del order-service lista al arrancar, sin importar cómo se creó
// (run.ps1, Docker o una base antigua de un compañero). Todo es idempotente:
// se puede correr en cada arranque y solo hace lo que falta. Nunca borra datos.
//
//   1. Columnas nuevas: subtotal / deliveryFee / commission en orders, category en products.
//   2. Índice único por nombre de producto (si hay nombres repetidos, se avisa y no se crea).
//   3. Catálogo inicial: crea los productos que falten (por nombre).
//   4. Pedidos antiguos: pasa los productos de las notas ("Pizza x2") a order_items
//      y calcula su subtotal y comisión (no cobraban envío; no toca el stock).
import { prisma } from "../config/database.js";
import { CATALOGO_INICIAL, STOCK_INICIAL } from "../data/catalogo.js";

const COLUMNAS = [
  `ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "subtotal" DECIMAL(10,2) NOT NULL DEFAULT 0`,
  `ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "deliveryFee" DECIMAL(10,2) NOT NULL DEFAULT 0`,
  `ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "commission" DECIMAL(10,2) NOT NULL DEFAULT 0`,
  `ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "category" TEXT`,
];

const productosDeNotas = (notas) =>
  (notas || "")
    .split(",")
    .map((parte) => parte.trim().match(/^(.+?)\s+x(\d+)$/i))
    .filter(Boolean)
    .map(([, nombre, cantidad]) => ({ nombre: nombre.trim(), cantidad: Number(cantidad) }));

const asegurarColumnas = async () => {
  for (const sql of COLUMNAS) await prisma.$executeRawUnsafe(sql);

  const [{ repetidos }] = await prisma.$queryRaw`
    SELECT count(*)::int AS repetidos FROM (
      SELECT lower("name") FROM "products" GROUP BY lower("name") HAVING count(*) > 1
    ) r`;
  if (repetidos > 0) {
    return { indice: false, aviso: `Hay ${repetidos} nombres de producto repetidos: no se creó el índice único` };
  }
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "products_name_key" ON "products"("name")`);
  return { indice: true };
};

const asegurarCatalogo = async () => {
  let creados = 0;
  for (const p of CATALOGO_INICIAL) {
    // Por nombre (sin depender del índice único): nunca duplica
    creados += await prisma.$executeRaw`
      INSERT INTO "products" ("name", "category", "price", "stock", "active", "createdAt", "updatedAt")
      SELECT ${p.name}, ${p.category}, ${p.price}, ${STOCK_INICIAL}, true, now(), now()
      WHERE NOT EXISTS (SELECT 1 FROM "products" WHERE lower("name") = lower(${p.name}))`;
  }
  return creados;
};

const migrarPedidosAntiguos = async (tasaComision) => {
  const productos = await prisma.$queryRaw`SELECT "id", "name", "price" FROM "products"`;
  const porNombre = new Map(productos.map((p) => [p.name.toLowerCase(), p]));

  const sinItems = await prisma.$queryRaw`
    SELECT o."id", o."notes" FROM "orders" o
    WHERE o."notes" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "order_items" i WHERE i."orderId" = o."id")
    ORDER BY o."id"`;

  let conItems = 0;
  for (const pedido of sinItems) {
    const lineas = productosDeNotas(pedido.notes)
      .map((l) => ({ ...l, producto: porNombre.get(l.nombre.toLowerCase()) }))
      .filter((l) => l.producto);
    if (lineas.length === 0) continue;

    await prisma.$transaction(
      lineas.map((l) => {
        const precio = Number(l.producto.price);
        return prisma.$executeRaw`
          INSERT INTO "order_items" ("orderId", "productId", "productName", "quantity", "unitPrice", "subtotal")
          VALUES (${pedido.id}, ${l.producto.id}, ${l.producto.name}, ${l.cantidad}, ${precio}, ${Math.round(precio * 100 * l.cantidad) / 100})`;
      })
    );
    conItems += 1;
  }

  const conDinero = await prisma.$executeRaw`
    UPDATE "orders"
    SET "subtotal" = "total",
        "deliveryFee" = 0,
        "commission" = ROUND("total" * ${tasaComision}::numeric, 2)
    WHERE "subtotal" = 0`;

  return { conItems, conDinero };
};

/** Prepara la base. Devuelve un resumen de lo que hizo (para el log). */
export const prepararBase = async ({ tasaComision }) => {
  const columnas = await asegurarColumnas();
  const productosCreados = await asegurarCatalogo();
  const pedidos = await migrarPedidosAntiguos(tasaComision);
  return { ...columnas, productosCreados, ...pedidos };
};
