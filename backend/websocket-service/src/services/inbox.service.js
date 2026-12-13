import { logger } from '../utils/logger.js';
import { createInternalHeaders } from './jwt.service.js';

// Canal propio de cada usuario para la campana y el chat (sockets con auth.canal = 'notificaciones').
export const userChannel = (userId) => `user:${userId}`;

export const INBOX_EVENTS = {
  NEW: 'NOTIFICATION_NEW',
  CHAT_MESSAGE: 'CHAT_MESSAGE',
  CHAT_STATUS: 'CHAT_STATUS',
  CHAT_SEND: 'CHAT_SEND'
};

const readResponse = async (response, defaultMessage) => {
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.success === false) {
    const error = new Error(result?.message || defaultMessage);
    error.status = response.status;
    throw error;
  }
  return result?.data ?? result;
};

/**
 * Cliente de notification-service: guarda los avisos de la campana y los mensajes del chat,
 * y los empuja en vivo al canal del usuario. Si notification-service no responde, el
 * despacho del pedido sigue igual: solo se registra el error.
 */
export const createInboxService = ({ io, env }) => {
  const baseUrl = env.notificationServiceUrl.replace(/\/+$/, '');

  const pushToUser = (userId, event, data) => {
    io.to(userChannel(userId)).emit(event, data);
  };

  const notify = async (userId, { type, orderId = null, message }) => {
    if (userId == null) return null;
    try {
      const response = await fetch(`${baseUrl}/api/notifications`, {
        method: 'POST',
        headers: createInternalHeaders(),
        body: JSON.stringify({ userId: Number(userId), orderId, type, message })
      });
      const notification = await readResponse(response, 'No se pudo guardar la notificación.');
      pushToUser(userId, INBOX_EVENTS.NEW, notification);
      return notification;
    } catch (error) {
      logger.error(`No se pudo notificar al usuario ${userId} (${type}):`, error.message);
      return null;
    }
  };

  const openChat = async ({ orderId, customerId, driverId }) => {
    try {
      const response = await fetch(`${baseUrl}/api/conversations`, {
        method: 'POST',
        headers: createInternalHeaders(),
        body: JSON.stringify({ orderId, customerId: Number(customerId), driverId: Number(driverId) })
      });
      await readResponse(response, 'No se pudo abrir el chat.');
      const status = { orderId, status: 'OPEN' };
      pushToUser(customerId, INBOX_EVENTS.CHAT_STATUS, status);
      pushToUser(driverId, INBOX_EVENTS.CHAT_STATUS, status);
    } catch (error) {
      logger.error(`No se pudo abrir el chat del pedido ${orderId}:`, error.message);
    }
  };

  const closeChat = async ({ orderId, customerId, driverId }) => {
    try {
      const response = await fetch(`${baseUrl}/api/conversations/${orderId}/close`, {
        method: 'PATCH',
        headers: createInternalHeaders()
      });
      await readResponse(response, 'No se pudo cerrar el chat.');
      const status = { orderId, status: 'CLOSED' };
      if (customerId != null) pushToUser(customerId, INBOX_EVENTS.CHAT_STATUS, status);
      if (driverId != null) pushToUser(driverId, INBOX_EVENTS.CHAT_STATUS, status);
    } catch (error) {
      logger.error(`No se pudo cerrar el chat del pedido ${orderId}:`, error.message);
    }
  };

  // El mensaje se guarda con la identidad de quien escribe: notification-service
  // comprueba que participa en el chat y que el chat siga abierto.
  const sendChatMessage = async ({ userId, role, orderId, text }) => {
    const response = await fetch(`${baseUrl}/api/conversations/${orderId}/messages`, {
      method: 'POST',
      headers: createInternalHeaders({ id: Number(userId), role }),
      body: JSON.stringify({ text })
    });
    const data = await readResponse(response, 'No se pudo enviar el mensaje.');

    pushToUser(data.customerId, INBOX_EVENTS.CHAT_MESSAGE, data.message);
    pushToUser(data.driverId, INBOX_EVENTS.CHAT_MESSAGE, data.message);

    const recipientId = Number(userId) === data.customerId ? data.driverId : data.customerId;
    pushToUser(recipientId, INBOX_EVENTS.NEW, data.notification);
    return data.message;
  };

  // Nombre para los avisos ("Kevin aceptó tu pedido"); sin auth-service se usa un texto genérico.
  const getUserName = async (userId) => {
    try {
      const url = `${env.authServiceUrl.replace(/\/+$/, '')}/api/auth/users/names?ids=${encodeURIComponent(userId)}`;
      const response = await fetch(url, { headers: createInternalHeaders() });
      const names = await readResponse(response, 'No se pudo consultar el nombre.');
      return names?.[String(userId)] || null;
    } catch {
      return null;
    }
  };

  return { notify, openChat, closeChat, sendChatMessage, getUserName };
};
