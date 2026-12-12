import { Router } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { getUserNames, listUsers, setUserActive, setUserPassword, setUserRole } from "../controllers/auth.controller.js";
import { errorResponse } from "../utils/response.js";

const router = Router();

// Cualquier usuario con sesión válida puede consultar nombres (solo el nombre de usuario).
const requireAuth = (req, res, next) => {
  const [scheme, token] = req.get("Authorization")?.trim().split(/\s+/) ?? [];

  if (scheme !== "Bearer" || !token) {
    return errorResponse(res, "Autenticación requerida", "Debes iniciar sesión para acceder a este recurso", 401);
  }

  try {
    req.user = jwt.verify(token, env.jwtSecret);
    return next();
  } catch {
    return errorResponse(res, "Token inválido", "La sesión expiró o el token no es válido", 401);
  }
};

// GET /api/auth/users/names?ids=1,2,3  ->  { "1": "Kevin", "2": "Fabian" }
router.get("/users/names", requireAuth, getUserNames);

// Solo administradores
const requireAdmin = (req, res, next) =>
  req.user?.role === "ADMIN"
    ? next()
    : errorResponse(res, "Acceso denegado", "Solo un administrador puede gestionar cuentas", 403);

// GET /api/auth/users?role=CUSTOMER|DELIVERY_PERSON
router.get("/users", requireAuth, requireAdmin, listUsers);

// PATCH /api/auth/users/:id/active  { active: true|false }
router.patch("/users/:id/active", requireAuth, requireAdmin, setUserActive);

// PATCH /api/auth/users/:id/password  { password }  (se guarda solo el hash)
router.patch("/users/:id/password", requireAuth, requireAdmin, setUserPassword);

// PATCH /api/auth/users/:id/role  { role: "CUSTOMER" | "DELIVERY_PERSON" }
router.patch("/users/:id/role", requireAuth, requireAdmin, setUserRole);

export default router;
