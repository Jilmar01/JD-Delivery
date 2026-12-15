import { prisma } from "../config/database.js";
import { HttpError } from "../utils/HttpError.js";
import { ROLES } from "../constants/roles.js";

const TIPOS = [
  "ORDER_CREATED",
  "ORDER_UPDATED",
  "ORDER_CANCELLED",
  "DELIVERY_ASSIGNED",
  "DELIVERY_UPDATED",
  "DELIVERY_COMPLETED",
  "NEW_MESSAGE",
];
const LIMITE_LISTA = 30;
const LIMITE_MENSAJES = 200;
const MAX_TEXTO = 500;

const idPositivo = (valor, campo) => {
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero) || numero <= 0) {
    throw new HttpError(`El campo ${campo} no es válido.`, 400);
  }
  return numero;
};

const resumir = (texto, largo = 80) =>
  texto.length > largo ? `${texto.slice(0, largo - 1)}…` : texto;

// ---------- Notificaciones (campana) ----------

export const listForUser = async (user) => {
  const userId = idPositivo(user.id, "userId");
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: LIMITE_LISTA,
    }),
    prisma.notification.count({ where: { userId, read: false } }),
  ]);
  return { items, unread };
};

export const createNotification = async ({ userId, orderId, type, message } = {}) => {
  const destino = idPositivo(userId, "userId");
  if (!TIPOS.includes(type)) throw new HttpError("El tipo de notificación no es válido.", 400);
  if (typeof message !== "string" || !message.trim()) {
    throw new HttpError("El mensaje de la notificación es obligatorio.", 400);
  }

  return prisma.notification.create({
    data: {
      userId: destino,
      orderId: orderId == null ? null : idPositivo(orderId, "orderId"),
      type,
      message: resumir(message.trim(), 300),
    },
  });
};

export const markRead = async (user, id) => {
  const userId = idPositivo(user.id, "userId");
  const { count } = await prisma.notification.updateMany({
    where: { id: idPositivo(id, "id"), userId },
    data: { read: true },
  });
  if (count === 0) throw new HttpError("La notificación no existe.", 404);
  return { updated: count };
};

// Marca como leídas todas las del usuario, o solo las de un pedido / tipo.
export const markAllRead = async (user, { orderId, type } = {}) => {
  const where = { userId: idPositivo(user.id, "userId"), read: false };
  if (orderId != null) where.orderId = idPositivo(orderId, "orderId");
  if (type != null) {
    if (!TIPOS.includes(type)) throw new HttpError("El tipo de notificación no es válido.", 400);
    where.type = type;
  }
  const { count } = await prisma.notification.updateMany({ where, data: { read: true } });
  return { updated: count };
};

// ---------- Chat del pedido ----------

const esParticipante = (conversation, user) =>
  [conversation.customerId, conversation.driverId].includes(Number(user.id));

const buscarConversacion = async (orderId, user) => {
  const conversation = await prisma.conversation.findUnique({
    where: { orderId: idPositivo(orderId, "orderId") },
  });
  if (!conversation) throw new HttpError("Este pedido todavía no tiene chat.", 404);
  if (user.role !== ROLES.ADMIN && !esParticipante(conversation, user)) {
    throw new HttpError("No participas en este chat.", 403);
  }
  return conversation;
};

// Se llama cuando un repartidor acepta el pedido. Si el pedido se reasigna, cambia el repartidor.
export const openConversation = async ({ orderId, customerId, driverId } = {}) => {
  const datos = {
    customerId: idPositivo(customerId, "customerId"),
    driverId: idPositivo(driverId, "driverId"),
  };
  const id = idPositivo(orderId, "orderId");
  return prisma.conversation.upsert({
    where: { orderId: id },
    create: { orderId: id, ...datos },
    update: { ...datos, status: "OPEN", closedAt: null },
  });
};

// Al entregar o cancelar: el chat queda en solo lectura.
export const closeConversation = async (orderId) => {
  const { count } = await prisma.conversation.updateMany({
    where: { orderId: idPositivo(orderId, "orderId"), status: "OPEN" },
    data: { status: "CLOSED", closedAt: new Date() },
  });
  return { closed: count > 0 };
};

export const getConversation = async (orderId, user) => {
  const conversation = await buscarConversacion(orderId, user);
  const ultimos = await prisma.message.findMany({
    where: { orderId: conversation.orderId },
    orderBy: { createdAt: "desc" },
    take: LIMITE_MENSAJES,
  });
  return { ...conversation, messages: ultimos.reverse() };
};

/**
 * Guarda el mensaje y avisa al otro participante en su campana.
 * Mientras tenga sin leer un aviso de mensaje de este pedido, ese mismo aviso se actualiza
 * con el último mensaje en lugar de crear uno nuevo por cada mensaje.
 */
export const sendMessage = async (orderId, user, text) => {
  const conversation = await buscarConversacion(orderId, user);
  if (!esParticipante(conversation, user)) throw new HttpError("No participas en este chat.", 403);
  if (conversation.status !== "OPEN") {
    throw new HttpError("El chat de este pedido está cerrado.", 409);
  }

  const limpio = typeof text === "string" ? text.trim() : "";
  if (!limpio) throw new HttpError("Escribe un mensaje.", 400);
  if (limpio.length > MAX_TEXTO) {
    throw new HttpError(`El mensaje no puede superar ${MAX_TEXTO} caracteres.`, 400);
  }

  const senderId = Number(user.id);
  const recipientId =
    senderId === conversation.customerId ? conversation.driverId : conversation.customerId;
  const remitente = senderId === conversation.customerId ? "tu cliente" : "tu repartidor";
  const referenciaPedido =
    senderId === conversation.customerId ? "" : ` (pedido #${conversation.orderId})`;
  const aviso = `Mensaje de ${remitente}${referenciaPedido}: ${resumir(limpio)}`;

  return prisma.$transaction(async (tx) => {
    const message = await tx.message.create({
      data: { orderId: conversation.orderId, senderId, text: limpio },
    });

    const pendiente = await tx.notification.findFirst({
      where: { userId: recipientId, orderId: conversation.orderId, type: "NEW_MESSAGE", read: false },
    });
    const notification = pendiente
      ? await tx.notification.update({
          where: { id: pendiente.id },
          data: { message: aviso, createdAt: new Date() },
        })
      : await tx.notification.create({
          data: { userId: recipientId, orderId: conversation.orderId, type: "NEW_MESSAGE", message: aviso },
        });

    return {
      message,
      notification,
      customerId: conversation.customerId,
      driverId: conversation.driverId,
    };
  });
};
