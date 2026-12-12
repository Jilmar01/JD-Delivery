import { logger } from "../utils/logger.js";
import * as authService from "../services/auth.service.js";
import { errorResponse, successResponse } from "../utils/response.js";

const handleError = (res, error, operation) => {
  logger.error(`${operation}:`, error);

  const statusCode = error.status || 500;

  const msgError = error.status
    ? error.message
    : "Error interno del servidor";

  return errorResponse(res, operation, msgError, statusCode);
};

// POST /api/auth/login
export const login = async (req, res) => {
  try {
    const result = await authService.login(req.body);
    return successResponse(res, "Inicio de sesión exitoso", result);
  } catch (error) {
    return handleError(res, error, "Error al iniciar sesión");
  }
};

// POST /api/auth/register
export const register = async (req, res) => {
  try {
    const user = await authService.register(req.body);
    return successResponse(res, "Usuario registrado correctamente", user, 201);
  } catch (error) {
    return handleError(res, error, "Error al registrar usuario");
  }
};

// GET /api/auth/users/names?ids=1,2,3
export const getUserNames = async (req, res) => {
  try {
    const names = await authService.getUserNames(req.query.ids);
    return successResponse(res, "Nombres consultados correctamente", names);
  } catch (error) {
    return handleError(res, error, "Error al consultar nombres de usuario");
  }
};

// GET /api/auth/users?role=CUSTOMER|DELIVERY_PERSON   (solo ADMIN)
export const listUsers = async (req, res) => {
  try {
    const users = await authService.listUsers({ role: req.query.role || undefined });
    return successResponse(res, "Usuarios consultados correctamente", users);
  } catch (error) {
    return handleError(res, error, "Error al consultar usuarios");
  }
};

// PATCH /api/auth/users/:id/active  { "active": true|false }   (solo ADMIN)
export const setUserActive = async (req, res) => {
  try {
    const user = await authService.setUserActive(req.params.id, req.body?.active);
    logger.info(
      `Cuenta #${user.id} (${user.username}) ${user.active ? "activada" : "desactivada"} por el administrador #${req.user.id}`
    );
    return successResponse(
      res,
      user.active ? "Cuenta activada" : "Cuenta desactivada",
      user
    );
  } catch (error) {
    return handleError(res, error, "Error al cambiar el estado de la cuenta");
  }
};

// PATCH /api/auth/users/:id/password  { password } (solo ADMIN)
export const setUserPassword = async (req, res) => {
  try {
    const user = await authService.setUserPassword(req.params.id, req.body?.password);
    // Nunca se registra ni se devuelve la contraseña ni su hash
    logger.info(`Contraseña de la cuenta #${user.id} (${user.username}) cambiada por el administrador #${req.user.id}`);
    return successResponse(res, "Contraseña actualizada", user);
  } catch (error) {
    return handleError(res, error, "Error al cambiar la contraseña");
  }
};

// PATCH /api/auth/users/:id/role  { role } (solo ADMIN)
export const setUserRole = async (req, res) => {
  try {
    const user = await authService.setUserRole(req.params.id, req.body?.role);
    logger.info(`Rol de la cuenta #${user.id} (${user.username}) cambiado a ${user.role} por el administrador #${req.user.id}`);
    return successResponse(res, "Rol actualizado", user);
  } catch (error) {
    return handleError(res, error, "Error al cambiar el rol");
  }
};
