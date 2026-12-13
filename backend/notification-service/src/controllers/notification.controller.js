import * as notificationService from "../services/notification.service.js";
import { successResponse, errorResponse } from "../utils/response.js";
import { logger } from "../utils/logger.js";

const handleError = (res, error, operation) => {
  const statusCode = error.status || 500;
  if (statusCode >= 500) logger.error(`${operation}:`, error);
  else logger.warn(`${operation}: ${error.message}`);

  return errorResponse(
    res,
    operation,
    error.status ? error.message : "Error interno del servidor",
    statusCode
  );
};

// GET /api/notifications  ->  { items, unread }
export const listNotifications = async (req, res) => {
  try {
    const data = await notificationService.listForUser(req.user);
    return successResponse(res, "Notificaciones consultadas", data);
  } catch (error) {
    return handleError(res, error, "Error al consultar notificaciones");
  }
};

// POST /api/notifications  { userId, orderId?, type, message }   (sistema)
export const createNotification = async (req, res) => {
  try {
    const notification = await notificationService.createNotification(req.body);
    logger.info(`Notificación ${notification.type} creada para el usuario ${notification.userId}`);
    return successResponse(res, "Notificación creada", notification, 201);
  } catch (error) {
    return handleError(res, error, "Error al crear la notificación");
  }
};

// PATCH /api/notifications/:id/read
export const markRead = async (req, res) => {
  try {
    const data = await notificationService.markRead(req.user, req.params.id);
    return successResponse(res, "Notificación marcada como leída", data);
  } catch (error) {
    return handleError(res, error, "Error al marcar la notificación");
  }
};

// PATCH /api/notifications/read-all  { orderId?, type? }
export const markAllRead = async (req, res) => {
  try {
    const data = await notificationService.markAllRead(req.user, req.body ?? {});
    return successResponse(res, "Notificaciones marcadas como leídas", data);
  } catch (error) {
    return handleError(res, error, "Error al marcar las notificaciones");
  }
};

// POST /api/conversations  { orderId, customerId, driverId }   (sistema)
export const openConversation = async (req, res) => {
  try {
    const conversation = await notificationService.openConversation(req.body);
    logger.info(`Chat del pedido ${conversation.orderId} abierto`);
    return successResponse(res, "Chat abierto", conversation, 201);
  } catch (error) {
    return handleError(res, error, "Error al abrir el chat");
  }
};

// PATCH /api/conversations/:orderId/close   (sistema)
export const closeConversation = async (req, res) => {
  try {
    const data = await notificationService.closeConversation(req.params.orderId);
    if (data.closed) logger.info(`Chat del pedido ${req.params.orderId} cerrado`);
    return successResponse(res, "Chat cerrado", data);
  } catch (error) {
    return handleError(res, error, "Error al cerrar el chat");
  }
};

// GET /api/conversations/:orderId  ->  chat con sus mensajes
export const getConversation = async (req, res) => {
  try {
    const conversation = await notificationService.getConversation(req.params.orderId, req.user);
    return successResponse(res, "Chat consultado", conversation);
  } catch (error) {
    return handleError(res, error, "Error al consultar el chat");
  }
};

// POST /api/conversations/:orderId/messages  { text }
export const sendMessage = async (req, res) => {
  try {
    const data = await notificationService.sendMessage(req.params.orderId, req.user, req.body?.text);
    logger.info(`Mensaje en el chat del pedido ${data.message.orderId} del usuario ${data.message.senderId}`);
    return successResponse(res, "Mensaje enviado", data, 201);
  } catch (error) {
    return handleError(res, error, "Error al enviar el mensaje");
  }
};
