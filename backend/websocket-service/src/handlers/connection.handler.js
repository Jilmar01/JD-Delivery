export const createConnectionHandler = ({
  driverHandler,
  customerHandler,
  adminHandler,
  inboxHandler
}) => {
  const handleConnection = (socket) => {
    // Conexión de la campana y el chat: va aparte de la del panel de cada rol.
    if (socket.handshake.auth?.canal === 'notificaciones') {
      inboxHandler.handleConnection(socket);
      return;
    }

    if (socket.user.role === 'ADMIN') {
      adminHandler.handleConnection(socket);
      return;
    }

    if (socket.user.role === 'DELIVERY_PERSON') {
      driverHandler.handleConnection(socket);
      return;
    }

    if (socket.user.role === 'CUSTOMER') {
      customerHandler.handleConnection(socket);
    }
  };

  return {
    handleConnection
  };
};
