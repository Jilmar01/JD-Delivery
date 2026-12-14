import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { errorResponse } from "../utils/response.js";
import { logger } from "../utils/logger.js";

export const requireAuth = (req, res, next) => {
  const authorization = req.get("Authorization");
  const [scheme, token, ...extra] = authorization?.trim().split(/\s+/) ?? [];

  if (scheme !== "Bearer" || !token || extra.length > 0) {
    logger.event("warn", {
      event: "auth.token.rejected",
      trace_id: req.traceId,
      reason: "missing_or_malformed"
    });
    return errorResponse(
      res,
      "Autenticación requerida",
      "Debes iniciar sesión para acceder a este recurso",
      401
    );
  }

  try {
    req.user = jwt.verify(token, env.jwtSecret);
    logger.event("info", {
      event: "auth.token.validated",
      trace_id: req.traceId,
      user_id: req.user?.id == null ? undefined : String(req.user.id),
      role: req.user?.role
    });
    return next();
  } catch {
    logger.event("warn", {
      event: "auth.token.rejected",
      trace_id: req.traceId,
      reason: "invalid_or_expired"
    });
    return errorResponse(
      res,
      "Token inválido",
      "La sesión expiró o el token no es válido",
      401
    );
  }
};

export const authorize = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return errorResponse(
      res,
      "Autenticación requerida",
      "Debes iniciar sesión para acceder a este recurso",
      401
    );
  }

  const userRole = typeof req.user.role === "string"
    ? req.user.role.toUpperCase()
    : "";
  const normalizedAllowedRoles = allowedRoles.map((role) =>
    typeof role === "string" ? role.toUpperCase() : ""
  );

  if (!normalizedAllowedRoles.includes(userRole)) {
    logger.event("warn", {
      event: "auth.authorization.denied",
      trace_id: req.traceId,
      user_id: req.user.id == null ? undefined : String(req.user.id),
      role: userRole,
      required_roles: normalizedAllowedRoles
    });
    return errorResponse(
      res,
      "Permiso denegado",
      "No tienes permisos para realizar esta acción",
      403
    );
  }

  return next();
};
