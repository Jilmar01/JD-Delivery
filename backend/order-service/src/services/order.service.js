import { logger } from "../utils/logger.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import axios from "axios";
import { HttpError } from "../utils/HttpError.js";
import { createTcpClient } from "../server/tcp.client.js";
import { env } from "../config/env.js";
import { ROLES } from "../constants/roles.js";
import { aDecimal, calcularDinero } from "./tarifas.js";

const transiciones = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["IN_TRANSIT", "CANCELLED"],
  IN_TRANSIT: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

const estadosValidos = Object.keys(transiciones);

const validarId = (id) => {
  const numero = Number(id);

  if (!Number.isSafeInteger(numero) || numero <= 0) {
    throw new HttpError(
      "El ID del pedido debe ser un entero positivo",
      400
    );
  }

  return numero;
};

// Productos del pedido: solo se confía en el id y la cantidad que manda el cliente;
// el nombre y el precio se toman de la tabla products.
const validarItems = (items) => {
  if (items !== undefined && !Array.isArray(items)) {
    throw new HttpError(
      "Los productos deben enviarse en un arreglo",
      400
    );
  }

  const orderItems = items ?? [];

  for (const item of orderItems) {
    if (
      !item ||
      !Number.isSafeInteger(item.productId) ||
      item.productId <= 0 ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0
    ) {
      throw new HttpError(
        "Uno o más productos tienen datos inválidos",
        400
      );
    }
  }

  // Si el mismo producto viene dos veces, se suman las cantidades
  const porProducto = new Map();
  for (const item of orderItems) {
    porProducto.set(item.productId, (porProducto.get(item.productId) || 0) + item.quantity);
  }
  return [...porProducto.entries()].map(([productId, quantity]) => ({ productId, quantity }));
};

export const createOrder = async (orderData, user, traceId) => {
  const {
    deliveryAddress,
    deliveryLat,
    deliveryLng,
    notes,
    total,
    items,
  } = orderData;
  const customerId = user?.role === ROLES.CUSTOMER
    ? String(user.id)
    : orderData.customerId;

  if (![ROLES.ADMIN, ROLES.CUSTOMER].includes(user?.role)) {
    throw new HttpError("No tienes permisos para crear pedidos", 403);
  }

  if (
    typeof customerId !== "string" ||
    !customerId.trim() ||
    typeof deliveryAddress !== "string" ||
    !deliveryAddress.trim() ||
    deliveryLat === undefined ||
    deliveryLng === undefined
  ) {
    throw new HttpError(
      "customerId, deliveryAddress, deliveryLat y deliveryLng son obligatorios",
      400
    );
  }

  const lat = Number(deliveryLat);
  const lng = Number(deliveryLng);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new HttpError("La latitud debe estar entre -90 y 90", 400);
  }

  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new HttpError("La longitud debe estar entre -180 y 180", 400);
  }

  if (notes !== undefined && notes !== null && typeof notes !== "string") {
    throw new HttpError("Las notas deben ser un texto", 400);
  }

  const orderItems = validarItems(items);
  const totalRecibido = total === undefined || total === null || total === "" ? null : Number(total);

  if (orderItems.length === 0 && (!Number.isFinite(totalRecibido) || totalRecibido <= 0)) {
    throw new HttpError("El pedido necesita productos o un total mayor que cero", 400);
  }

  // 1. Crear el pedido: precios de la base, descuento de stock y reparto del dinero,
  //    todo en una transacción (si un producto no alcanza, no se crea nada).
  let order;

  logger.event("info", {
    event: "order.db.transaction.started",
    trace_id: traceId,
    user_id: user?.id == null ? undefined : String(user.id),
    customer_id: String(customerId)
  });
  try {
    order = await prisma.$transaction(async (tx) => {
      let lineas = [];
      let dinero;

      if (orderItems.length > 0) {
        const productos = await tx.product.findMany({
          where: { id: { in: orderItems.map((i) => i.productId) } },
        });
        const porId = new Map(productos.map((p) => [p.id, p]));

        lineas = orderItems.map((item) => {
          const producto = porId.get(item.productId);
          if (!producto || !producto.active) {
            throw new HttpError("Uno de los productos ya no está disponible", 400);
          }
          const precio = Math.round(Number(producto.price) * 100);
          return {
            productId: producto.id,
            productName: producto.name,
            quantity: item.quantity,
            precio,
            subtotal: precio * item.quantity,
          };
        });

        dinero = calcularDinero(lineas.reduce((suma, l) => suma + l.subtotal, 0));

        // El total que vio el cliente debe coincidir con el de la base (±1 centavo)
        if (totalRecibido !== null && Math.abs(Math.round(totalRecibido * 100) - dinero.total) > 1) {
          throw new HttpError(
            `El total cambió: ahora es $${aDecimal(dinero.total)}. Revisa tu carrito y vuelve a confirmar.`,
            409
          );
        }

        // Descontar stock solo si alcanza (condición en el mismo UPDATE: seguro ante pedidos simultáneos)
        for (const linea of lineas) {
          const { count } = await tx.product.updateMany({
            where: { id: linea.productId, stock: { gte: linea.quantity } },
            data: { stock: { decrement: linea.quantity } },
          });
          if (count === 0) {
            throw new HttpError(`No hay stock suficiente de ${linea.productName}`, 409);
          }
        }
      } else {
        // Pedido sin productos detallados (creado por el admin con un total): sin envío
        dinero = calcularDinero(Math.round(totalRecibido * 100), { conEnvio: false });
      }

      return tx.order.create({
        data: {
          customerId: customerId.trim(),
          deliveryAddress: deliveryAddress.trim(),
          deliveryLat: lat,
          deliveryLng: lng,
          notes: notes?.trim() || null,
          subtotal: new Prisma.Decimal(aDecimal(dinero.subtotal)),
          deliveryFee: new Prisma.Decimal(aDecimal(dinero.deliveryFee)),
          commission: new Prisma.Decimal(aDecimal(dinero.commission)),
          total: new Prisma.Decimal(aDecimal(dinero.total)),
          items: {
            create: lineas.map((linea) => ({
              productId: linea.productId,
              productName: linea.productName,
              quantity: linea.quantity,
              unitPrice: new Prisma.Decimal(aDecimal(linea.precio)),
              subtotal: new Prisma.Decimal(aDecimal(linea.subtotal)),
            })),
          },
        },
        include: {
          items: true,
        },
      });
    });
  } catch (error) {
    logger.event(error.status && error.status < 500 ? "warn" : "error", {
      event: "order.db.transaction.rolled_back",
      trace_id: traceId,
      user_id: user?.id == null ? undefined : String(user.id),
      customer_id: String(customerId),
      phase: "database_transaction",
      error_code: error.code || (error.status ? `HTTP_${error.status}` : "DATABASE_ERROR")
    });
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2003") {
        throw new HttpError(
          "El cliente o alguno de los productos no existe",
          400
        );
      }
    }

    throw error;
  }

  logger.event("info", {
    event: "order.db.transaction.committed",
    trace_id: traceId,
    user_id: user?.id == null ? undefined : String(user.id),
    customer_id: order.customerId,
    order_id: order.id
  });

  // 2. Solicitar la creación de la entrega
  // Notificar al socket-service para que busque repartidores para el pedido.
  try {
    logger.event("info", {
      event: "dispatch.request.started",
      trace_id: traceId,
      order_id: order.id,
      destination: "socket-service"
    });
    const tcpClient = createTcpClient({
      serviceUrl: env.socketServiceUrl,
    });

    await tcpClient.sendMessage("NEW_ORDER", {
      orderId: order.id,
      deliveryAddress: order.deliveryAddress,
      deliveryLat: Number(order.deliveryLat),
      deliveryLng: Number(order.deliveryLng),
    }, traceId);
    logger.event("info", {
      event: "dispatch.request.sent",
      trace_id: traceId,
      order_id: order.id,
      destination: "socket-service"
    });
  } catch (error) {
    logger.event("error", {
      event: "dispatch.request.failed",
      trace_id: traceId,
      order_id: order.id,
      destination: "socket-service",
      error_code: error.code || "SOCKET_SERVICE_UNAVAILABLE"
    });
  }
 
  return order;
};

export const getAllOrders = async (filters = {}, user) => {
  if (![ROLES.ADMIN, ROLES.CUSTOMER].includes(user?.role)) {
    throw new HttpError("No tienes permisos para consultar pedidos", 403);
  }

  const where = {};

  if (user.role === ROLES.CUSTOMER) {
    where.customerId = String(user.id);
  } else if (filters.customerId !== undefined && filters.customerId !== "") {
    if (typeof filters.customerId !== "string" || !filters.customerId.trim()) {
      throw new HttpError("El cliente proporcionado no es válido", 400);
    }
    where.customerId = filters.customerId;
  }

  if (filters.status !== undefined) {
    if (typeof filters.status !== "string") {
      throw new HttpError("El estado proporcionado no es valido", 400);
    }

    const status = filters.status.toUpperCase();
    if (!estadosValidos.includes(status)) {
      throw new HttpError("El estado proporcionado no es valido", 400);
    }

    where.status = status;
  }

  return prisma.order.findMany({
    where,
    include: {
      items: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });
};

export const getOrderById = async (idParam, user) => {
  const id = validarId(idParam);

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      items: true,
    },
  });

  if (!order) {
    throw new HttpError("Pedido no encontrado", 404);
  }

  if (user?.role === ROLES.CUSTOMER && order.customerId !== String(user.id)) {
    throw new HttpError("No tienes permiso para consultar este pedido", 403);
  }

  if (![ROLES.ADMIN, ROLES.CUSTOMER].includes(user?.role)) {
    throw new HttpError("No tienes permisos para consultar pedidos", 403);
  }

  return order;
};

export const deleteOrder = async (idParam) => {
  const id = validarId(idParam);

  try {
    return await prisma.order.delete({ where: { id } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new HttpError("Pedido no encontrado", 404);
    }
    throw error;
  }
};


export const updateOrderStatus = async (idParam, status, user) => {
  const id = validarId(idParam);
  const nextStatus = typeof status === "string"
    ? status.toUpperCase()
    : status;

  if (
    typeof nextStatus !== "string" ||
    !Object.prototype.hasOwnProperty.call(transiciones, nextStatus)
  ) {
    throw new HttpError("El estado proporcionado no es válido", 400);
  }

  if (![ROLES.ADMIN, ROLES.CUSTOMER].includes(user?.role)) {
    throw new HttpError("No tienes permisos para actualizar pedidos", 403);
  }

  if (user.role === ROLES.CUSTOMER && nextStatus !== "CANCELLED") {
    throw new HttpError("El cliente solamente puede cancelar su pedido", 403);
  }

  const updatedOrder = await prisma.$transaction(async (tx) => {
    const pedido = await tx.order.findUnique({
      where: { id },
    });

    if (!pedido) {
      throw new HttpError("Pedido no encontrado", 404);
    }

    if (
      user.role === ROLES.CUSTOMER &&
      pedido.customerId !== String(user.id)
    ) {
      throw new HttpError("No tienes permiso para modificar este pedido", 403);
    }

    if (!transiciones[pedido.status]) {
      throw new HttpError("El pedido tiene un estado no reconocido", 500);
    }

    if (!transiciones[pedido.status].includes(nextStatus)) {
      throw new HttpError(
        `No se permite cambiar de ${pedido.status} a ${nextStatus}`,
        409
      );
    }

    // Al cancelar, los productos vuelven al stock
    if (nextStatus === "CANCELLED") {
      const lineas = await tx.orderItem.findMany({ where: { orderId: id } });
      for (const linea of lineas) {
        await tx.product.updateMany({
          where: { id: linea.productId },
          data: { stock: { increment: linea.quantity } },
        });
      }
    }

    return tx.order.update({
      where: { id },
      data: { status: nextStatus },
      include: {
        items: true,
      },
    });
  });

  // Notificar al TCP Server cuando se cancela el pedido
  if (nextStatus === "CANCELLED") {
    try {
      const tcpClient = createTcpClient({
        serviceUrl: env.socketServiceUrl,
      });

      await tcpClient.sendMessage("CANCEL_ORDER", {
        orderId: updatedOrder.id,
      });
    } catch (error) {
      logger.error(
        "Pedido cancelado en BD, pero no se notificó al TCP Server:",
        error.message
      );
    }
  }

  return updatedOrder;
};


export const getOrdersByStatus = async (status) => {
  if (!status || typeof status !== "string") {
    throw new HttpError(
      "El parametro status es obligatorio",
      400
    );
  }

  const normalizedStatus = status.toUpperCase();

  if (!estadosValidos.includes(normalizedStatus)) {
    throw new HttpError(
      "El estado proporcionado no es valido",
      400
    );
  }

  return prisma.order.findMany({
    where: {
      status: normalizedStatus,
    },
    include: {
      items: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });
};

// Envío (lo que gana el repartidor) de varios pedidos: solo id y monto, nada del cliente.
// Lo usa el panel del repartidor, que no tiene acceso al resto del pedido.
export const getDeliveryFees = async (idsTexto) => {
  const ids = String(idsTexto ?? "")
    .split(",")
    .map((id) => Number(id))
    .filter((id) => Number.isSafeInteger(id) && id > 0)
    .slice(0, 200);

  if (ids.length === 0) return [];

  const pedidos = await prisma.order.findMany({
    where: { id: { in: ids } },
    select: { id: true, deliveryFee: true },
  });
  return pedidos.map((p) => ({ id: p.id, deliveryFee: Number(p.deliveryFee) }));
};
