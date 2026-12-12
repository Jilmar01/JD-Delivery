import bcrypt from "bcryptjs";
import { prisma } from "../config/database.js";
import { HttpError } from "../utils/HttpError.js";
import { signAccessToken } from "./token.service.js";

const ROLES = ["CUSTOMER", "DELIVERY_PERSON"];

// Autenticación de usuario
export const login = async ({ username, email, password } = {}) => {
  const identifier = typeof username === "string" && username.trim()
    ? username
    : email;

  if (
    typeof identifier !== "string" ||
    typeof password !== "string" ||
    !identifier.trim() ||
    !password
  ) {
    throw new HttpError("Usuario y contraseña son obligatorios", 400);
  }

  const cleanIdentifier = identifier.trim();
  const user =
    (await prisma.user.findFirst({
      where: { username: { equals: cleanIdentifier, mode: "insensitive" } },
    })) ||
    (await prisma.user.findUnique({
      where: { email: cleanIdentifier.toLowerCase() },
    }));

  if (!user || !(await bcrypt.compare(password, user.password))) {
    throw new HttpError("Credenciales incorrectas", 401);
  }

  if (!user.active) {
    throw new HttpError("La cuenta está desactivada", 403);
  }

  const token = signAccessToken({ id: user.id, role: user.role });

  return {
    token,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
    },
  };
};

// Registro de usuario
export const register = async ({ username, email, password, role } = {}) => {
  if (
    typeof username !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string" ||
    !username.trim() ||
    !email.trim() ||
    !password
  ) {
    throw new HttpError("Usuario, correo y contraseña son obligatorios", 400);
  }

  const userRole = role ?? "CUSTOMER";
  if (!ROLES.includes(userRole)) {
    throw new HttpError("El rol debe ser CUSTOMER o DELIVERY_PERSON", 400);
  }

  const usernameClean = username.trim();
  const emailClean = email.trim().toLowerCase();

  if (usernameClean.length < 3 || usernameClean.length > 50) {
    throw new HttpError("El usuario debe tener entre 3 y 50 caracteres", 400);
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
    throw new HttpError("El correo electrónico no es válido", 400);
  }

  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    throw new HttpError(
      "La contraseña debe tener al menos 8 caracteres y no superar 72 bytes",
      400
    );
  }

  if (await prisma.user.findUnique({ where: { email: emailClean } })) {
    throw new HttpError("El correo ya está registrado", 409);
  }

  if (await prisma.user.findUnique({ where: { username: usernameClean } })) {
    throw new HttpError("El nombre de usuario ya está registrado", 409);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  try {
    return await prisma.user.create({
      data: {
        username: usernameClean,
        email: emailClean,
        password: passwordHash,
        role: userRole,
      },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        active: true,
        createdAt: true,
      },
    });
  } catch (error) {
    if (error.code === "P2002") {
      throw new HttpError(
        "El correo o nombre de usuario ya está registrado",
        409
      );
    }
    throw error;
  }
};

// Devuelve { [id]: username } para los ids pedidos (máx. 50). Solo expone el nombre de usuario.
export const getUserNames = async (idsParam) => {
  const ids = [
    ...new Set(
      String(idsParam ?? "")
        .split(",")
        .map((id) => Number(id.trim()))
        .filter((id) => Number.isSafeInteger(id) && id > 0)
    ),
  ].slice(0, 50);

  if (ids.length === 0) return {};

  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, username: true },
  });

  return Object.fromEntries(users.map((user) => [String(user.id), user.username]));
};

// --- Administración de cuentas (solo ADMIN) ---

const CAMPOS_PUBLICOS = {
  id: true,
  username: true,
  email: true,
  phone: true,
  role: true,
  active: true,
  createdAt: true,
};

// Clientes y repartidores (los administradores no se listan ni se desactivan aquí)
export const listUsers = async ({ role } = {}) => {
  if (role !== undefined && !ROLES.includes(role)) {
    throw new HttpError(`Rol no válido. Usa: ${ROLES.join(", ")}`, 400);
  }

  return prisma.user.findMany({
    where: { role: role ?? { in: ROLES } },
    select: CAMPOS_PUBLICOS,
    orderBy: [{ role: "asc" }, { username: "asc" }],
  });
};

// Activa o desactiva una cuenta; una cuenta desactivada ya no puede iniciar sesión
export const setUserActive = async (idParam, active) => {
  const id = Number(idParam);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpError("Id de usuario no válido", 400);
  }
  if (typeof active !== "boolean") {
    throw new HttpError('El campo "active" debe ser true o false', 400);
  }

  const user = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!user) throw new HttpError("El usuario no existe", 404);
  if (!ROLES.includes(user.role)) {
    throw new HttpError("Solo se pueden activar o desactivar clientes y repartidores", 403);
  }

  return prisma.user.update({ where: { id }, data: { active }, select: CAMPOS_PUBLICOS });
};

// El administrador asigna una nueva contraseña. Se guarda solo el hash bcrypt:
// nadie (ni el admin) puede ver la contraseña actual ni la nueva después de guardarla.
export const setUserPassword = async (idParam, password) => {
  const id = Number(idParam);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpError("Id de usuario no válido", 400);
  }
  if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    throw new HttpError("La contraseña debe tener al menos 8 caracteres y no superar 72 bytes", 400);
  }

  const user = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!user) throw new HttpError("El usuario no existe", 404);
  if (!ROLES.includes(user.role)) {
    throw new HttpError("Solo se puede cambiar la contraseña de clientes y repartidores", 403);
  }

  return prisma.user.update({
    where: { id },
    data: { password: await bcrypt.hash(password, 12) },
    select: CAMPOS_PUBLICOS,
  });
};

// El administrador cambia el rol entre cliente y repartidor (nunca a ADMIN ni de un ADMIN).
export const setUserRole = async (idParam, role) => {
  const id = Number(idParam);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpError("Id de usuario no válido", 400);
  }
  if (!ROLES.includes(role)) {
    throw new HttpError("El rol debe ser CUSTOMER o DELIVERY_PERSON", 400);
  }

  const user = await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!user) throw new HttpError("El usuario no existe", 404);
  if (!ROLES.includes(user.role)) {
    throw new HttpError("Solo se puede cambiar el rol de clientes y repartidores", 403);
  }

  return prisma.user.update({ where: { id }, data: { role }, select: CAMPOS_PUBLICOS });
};
