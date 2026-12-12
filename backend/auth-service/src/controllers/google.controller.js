import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { errorResponse, successResponse } from "../utils/response.js";
import * as googleService from "../services/google.service.js";

const RUTA_COOKIE = "/api/auth/google";

const leerCookie = (req, nombre) => {
  for (const parte of String(req.headers.cookie ?? "").split(";")) {
    const [clave, ...valor] = parte.trim().split("=");
    if (clave === nombre) return decodeURIComponent(valor.join("="));
  }
  return "";
};

const cookieNonce = (valor, maxAgeS) =>
  `${googleService.COOKIE_NONCE}=${valor}; Path=${RUTA_COOKIE}; HttpOnly; SameSite=Lax; Max-Age=${maxAgeS}`;

// Vuelve al frontend; los datos van en el fragmento (#), que no se envía a ningún servidor
const volverAlFrontend = (res, datos) =>
  res.redirect(`${env.frontendUrl}/#${new URLSearchParams(datos)}`);

// GET /api/auth/google
export const iniciarGoogle = (req, res) => {
  try {
    const { url, nonce, maxAgeS } = googleService.crearUrlAutorizacion();
    res.setHeader("Set-Cookie", cookieNonce(nonce, maxAgeS));
    return res.redirect(url);
  } catch (error) {
    logger.warn(`Inicio con Google no disponible: ${error.message}`);
    return volverAlFrontend(res, { oauth_error: error.message });
  }
};

// GET /api/auth/google/callback?code=...&state=...
export const callbackGoogle = async (req, res) => {
  res.setHeader("Set-Cookie", cookieNonce("", 0));

  if (req.query.error) {
    const mensaje = req.query.error === "access_denied"
      ? "Cancelaste el inicio de sesión con Google"
      : `Google devolvió un error: ${req.query.error}`;
    return volverAlFrontend(res, { oauth_error: mensaje });
  }

  try {
    const { codigo, user, registro } = await googleService.completarInicioGoogle({
      code: req.query.code,
      state: req.query.state,
      nonceCookie: leerCookie(req, googleService.COOKIE_NONCE),
    });
    if (registro) {
      // Correo nuevo: el frontend muestra la elección de rol
      return volverAlFrontend(res, {
        oauth_registro: registro.codigo,
        correo: registro.email,
        nombre: registro.nombre,
      });
    }
    logger.info(`Inicio con Google: cuenta #${user.id} (${user.username})`);
    return volverAlFrontend(res, { oauth_code: codigo });
  } catch (error) {
    logger.error("Error en el inicio con Google:", error);
    return volverAlFrontend(res, {
      oauth_error: error.status ? error.message : "No se pudo iniciar sesión con Google",
    });
  }
};

// POST /api/auth/google/exchange  { code }
export const canjearGoogle = (req, res) => {
  try {
    const sesion = googleService.canjearCodigoSesion(req.body?.code);
    return successResponse(res, "Inicio de sesión exitoso", sesion);
  } catch (error) {
    return errorResponse(res, "Error al iniciar sesión con Google", error.message, error.status || 500);
  }
};

// POST /api/auth/google/register  { code, role }
export const registrarGoogle = async (req, res) => {
  try {
    const { sesion, user } = await googleService.registrarConGoogle(req.body);
    logger.info(`Registro con Google: cuenta #${user.id} (${user.username}) como ${user.role}`);
    return successResponse(res, "Cuenta creada con Google", sesion, 201);
  } catch (error) {
    if (!error.status) logger.error("Error al registrar con Google:", error);
    return errorResponse(
      res,
      "Error al registrar con Google",
      error.status ? error.message : "Error interno del servidor",
      error.status || 500
    );
  }
};

// GET /api/auth/google/status -> el login muestra u oculta el botón
export const estadoGoogle = (req, res) =>
  successResponse(res, "Estado de Google", { enabled: googleService.googleConfigurado() });
