import express from "express";
import { requireAuth, requireAdmin } from "../middleware/auth.middleware.js";
import {
  listNotifications,
  createNotification,
  markRead,
  markAllRead,
  openConversation,
  closeConversation,
  getConversation,
  sendMessage,
} from "../controllers/notification.controller.js";

const router = express.Router();

// Campana: cada usuario ve y marca solo las suyas (el id sale del JWT).
router.get("/api/notifications", requireAuth, listNotifications);
router.patch("/api/notifications/read-all", requireAuth, markAllRead);
router.patch("/api/notifications/:id/read", requireAuth, markRead);
// Solo el sistema (websocket-service, token interno ADMIN) crea notificaciones.
router.post("/api/notifications", requireAuth, requireAdmin, createNotification);

// Chat cliente-repartidor de un pedido.
router.post("/api/conversations", requireAuth, requireAdmin, openConversation);
router.patch("/api/conversations/:orderId/close", requireAuth, requireAdmin, closeConversation);
router.get("/api/conversations/:orderId", requireAuth, getConversation);
router.post("/api/conversations/:orderId/messages", requireAuth, sendMessage);

export default router;
