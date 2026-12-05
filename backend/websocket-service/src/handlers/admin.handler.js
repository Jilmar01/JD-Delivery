import { logger } from '../utils/logger.js';
import { ADMIN_ROOM } from '../protocols/message.types.js';

export const createAdminHandler = () => ({
  handleConnection: (socket) => {
    socket.join(ADMIN_ROOM);
    logger.info(`Administrador conectado: ${socket.user.userId}`);

    socket.on('disconnect', (reason) => {
      logger.info(
        `Administrador desconectado: ${socket.user.userId} (motivo: ${reason})`
      );
    });
  }
});
