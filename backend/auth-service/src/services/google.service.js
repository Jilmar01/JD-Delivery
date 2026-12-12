import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { prisma } from "../config/database.js";
import { HttpError } from "../utils/HttpError.js";
import { signAccessToken } from "./token.service.js";

// Inicio de sesión con Google: flujo "authorization code" de OAuth 2.0.
// 1. /google           -> redirige a Google con un "state" firmado (protección CSRF)
// 2. /google/callback  -> Google devuelve un "code"; se canjea por los datos del usuario
// 3. Se redirige al frontend con un código de un solo uso (no el JWT en la URL)
// 4. /google/exchange  -> el frontend canjea ese código por el JWT de la app
//    Si el correo es nuevo, antes elige su rol: /google/register crea la cuenta

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export const COOKIE_NONCE = "jd_oauth_nonce";
const STATE_TTL_S = 10 * 60;
const CODIGO_TTL_MS = 60 * 1000;
const REGISTRO_TTL_MS = 10 * 60 * 1000;
const ROLES_REGISTRO = ["CUSTOMER", "DELIVERY_PERSON"];

// Códigos de un solo uso entregados al frontend: codigo -> { sesion, vence }
const codigos = new Map();
// Registros con Google esperando que el usuario elija su rol: codigo -> { perfil, vence }
const registros = new Map();

const limpiarVencidos = (mapa) => {
  const ahora = Date.now();
  for (const [clave, valor] of mapa) if (valor.vence < ahora) mapa.delete(clave);
};

const sesionDe = (user) => ({
  token: signAccessToken({ id: user.id, role: user.role }),
  user: { id: user.id, username: user.username, email: user.email, role: user.role },
});

export const googleConfigurado = () =>
  Boolean(env.google.clientId && env.google.clientSecret);

/** URL de Google a la que se envía al usuario, más el nonce que va en la cookie. */
export const crearUrlAutorizacion = () => {
  if (!googleConfigurado()) {
    throw new HttpError("El inicio de sesión con Google no está configurado", 503);
  }

  const nonce = crypto.randomBytes(16).toString("hex");
  const state = jwt.sign({ nonce }, env.sessionSecret, { expiresIn: STATE_TTL_S });
  const params = new URLSearchParams({
    client_id: env.google.clientId,
    redirect_uri: env.google.callbackUrl,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });

  return { url: `${GOOGLE_AUTH_URL}?${params}`, nonce, maxAgeS: STATE_TTL_S };
};

const verificarState = (state, nonceCookie) => {
  try {
    const { nonce } = jwt.verify(String(state ?? ""), env.sessionSecret);
    if (nonce && nonceCookie && nonce === nonceCookie) return;
  } catch {
    // cae al error de abajo
  }
  throw new HttpError("La solicitud de Google no es válida o expiró. Intenta de nuevo.", 400);
};

const canjearCodigoGoogle = async (code) => {
  const respuesta = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: String(code),
      client_id: env.google.clientId,
      client_secret: env.google.clientSecret,
      redirect_uri: env.google.callbackUrl,
      grant_type: "authorization_code",
    }),
  });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok || !datos.access_token) {
    throw new HttpError(
      `Google rechazó el inicio de sesión (${datos.error_description || datos.error || respuesta.status})`,
      502
    );
  }
  return datos.access_token;
};

const obtenerPerfilGoogle = async (accessToken) => {
  const respuesta = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const perfil = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok || !perfil.email) {
    throw new HttpError("No se pudo leer el perfil de Google", 502);
  }
  if (perfil.email_verified === false) {
    throw new HttpError("El correo de Google no está verificado", 403);
  }
  return perfil;
};

// Nombre de usuario único a partir del nombre de Google (o del correo)
const nombreDisponible = async (perfil) => {
  const delCorreo = perfil.email.split("@")[0];
  let base = String(perfil.name || delCorreo).replace(/\s+/g, " ").trim().slice(0, 45);
  if (base.length < 3) base = delCorreo.slice(0, 45).padEnd(3, "0");

  for (let i = 1; i < 1000; i += 1) {
    const candidato = i === 1 ? base : `${base} ${i}`;
    const existe = await prisma.user.findFirst({
      where: { username: { equals: candidato, mode: "insensitive" } },
      select: { id: true },
    });
    if (!existe) return candidato;
  }
  return `${base.slice(0, 36)} ${crypto.randomBytes(4).toString("hex")}`;
};

/**
 * Procesa la vuelta de Google.
 * - Cuenta existente: devuelve { codigo } de un solo uso para canjear por la sesión.
 * - Correo nuevo: devuelve { registro } para que el usuario elija su rol.
 */
export const completarInicioGoogle = async ({ code, state, nonceCookie }) => {
  if (!googleConfigurado()) {
    throw new HttpError("El inicio de sesión con Google no está configurado", 503);
  }
  verificarState(state, nonceCookie);
  if (!code) throw new HttpError("Google no devolvió el código de autorización", 400);

  const perfil = await obtenerPerfilGoogle(await canjearCodigoGoogle(code));
  const email = perfil.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    limpiarVencidos(registros);
    const codigo = crypto.randomBytes(32).toString("base64url");
    registros.set(codigo, {
      perfil: { email, name: perfil.name || "" },
      vence: Date.now() + REGISTRO_TTL_MS,
    });
    return { registro: { codigo, email, nombre: perfil.name || "" } };
  }

  if (!user.active) throw new HttpError("La cuenta está desactivada", 403);

  limpiarVencidos(codigos);
  const codigo = crypto.randomBytes(32).toString("base64url");
  codigos.set(codigo, { sesion: sesionDe(user), vence: Date.now() + CODIGO_TTL_MS });
  return { codigo, user };
};

/** Crea la cuenta de Google con el rol elegido y devuelve la sesión. */
export const registrarConGoogle = async ({ code, role } = {}) => {
  if (!ROLES_REGISTRO.includes(role)) {
    throw new HttpError("Elige si eres cliente o repartidor", 400);
  }
  const registro = registros.get(String(code ?? ""));
  if (!registro || registro.vence < Date.now()) {
    registros.delete(String(code ?? ""));
    throw new HttpError("El registro con Google expiró. Vuelve a continuar con Google.", 400);
  }
  registros.delete(String(code));

  const { email } = registro.perfil;
  if (await prisma.user.findUnique({ where: { email } })) {
    throw new HttpError("El correo ya está registrado. Inicia sesión con Google.", 409);
  }

  // Contraseña aleatoria: la cuenta entra con Google (puede crear una con "¿Olvidaste tu contraseña?")
  const password = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 12);
  try {
    const user = await prisma.user.create({
      data: { username: await nombreDisponible(registro.perfil), email, password, role },
    });
    return { sesion: sesionDe(user), user };
  } catch (error) {
    if (error.code === "P2002") {
      throw new HttpError("El correo ya está registrado. Inicia sesión con Google.", 409);
    }
    throw error;
  }
};

/** Canjea el código de un solo uso por la sesión (token + usuario). */
export const canjearCodigoSesion = (codigo) => {
  const registro = codigos.get(String(codigo ?? ""));
  codigos.delete(String(codigo ?? ""));
  if (!registro || registro.vence < Date.now()) {
    throw new HttpError("El código de Google expiró. Vuelve a iniciar sesión.", 400);
  }
  return registro.sesion;
};
