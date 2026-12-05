import { Router } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { getUserNames } from "../controllers/auth.controller.js";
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

export default router;
