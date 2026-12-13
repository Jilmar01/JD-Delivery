import { logger } from '../utils/logger.js';
import { INBOX_EVENTS, userChannel } from '../services/inbox.service.js';

/**
 * Conexiones de la campana y el chat (auth.canal = 'notificaciones').
 * Van aparte de la conexión del panel: no registran al repartidor como en línea ni
 * reciben ofertas; solo entran al canal del usuario y envían mensajes del chat.
 */
export const createInboxHandler = ({ inboxService }) => ({
  handleConnection: (socket) => {
    const { userId, role } = socket.user;
    socket.join(userChannel(userId));

    socket.on(INBOX_EVENTS.CHAT_SEND, async (data, acknowledge) => {
      const respond = (result) => {
        if (typeof acknowledge === 'function') acknowledge(result);
      };

      try {
        const orderId = Number(data?.orderId);
        if (!Number.isSafeInteger(orderId) || orderId <= 0) {
          throw new Error('El pedido del chat no es válido.');
        }
        if (role === 'ADMIN') throw new Error('El administrador no participa en los chats.');

        const message = await inboxService.sendChatMessage({ userId, role, orderId, text: data?.text });
        respond({ success: true, data: message });
      } catch (error) {
        if (!error.status || error.status >= 500) {
          logger.error(`Chat del pedido ${data?.orderId}: no se pudo enviar el mensaje de ${userId}:`, error.message);
        }
        respond({ success: false, message: error.message });
      }
    });
  }
});
