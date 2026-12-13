import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { ROLES } from "../constants/roles.js";
import { errorResponse } from "../utils/response.js";

// Toda la API exige el JWT de auth-service: { id, role }.
export const requireAuth = (req, res, next) => {
  const authorization = req.get("Authorization");
  const [scheme, token, ...extra] = authorization?.trim().split(/\s+/) ?? [];

  if (scheme !== "Bearer" || !token || extra.length > 0) {
    return errorResponse(res, "Autenticación requerida", "Debes iniciar sesión para acceder a este recurso", 401);
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    if (!Object.values(ROLES).includes(decoded.role)) throw new Error("Rol no válido");
    req.user = { id: decoded.id ?? decoded.sub, role: decoded.role };
    return next();
  } catch {
    return errorResponse(res, "Token inválido", "La sesión expiró o el token no es válido", 401);
  }
};

// Crear notificaciones y abrir o cerrar chats lo hace el sistema (websocket-service),
// que se identifica con un token interno de rol ADMIN.
export const requireAdmin = (req, res, next) => {
  if (req.user?.role !== ROLES.ADMIN) {
    return errorResponse(res, "Permiso denegado", "No tienes permisos para realizar esta acción", 403);
  }
  return next();
};
