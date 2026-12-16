// Administración de usuarios desde la terminal (no expuesto por HTTP).
// Uso (desde backend/auth-service):
//   npm run usuarios -- listar
//   npm run usuarios -- hay-admin            (imprime si/no)
//   npm run usuarios -- crear-admin <usuario> <correo> <contraseña>
//   INITIAL_USERS_PASSWORD=... npm run usuarios -- crear-iniciales
//   npm run usuarios -- rol <correo|id> <CUSTOMER|DELIVERY_PERSON|ADMIN>
//   npm run usuarios -- eliminar <correo|id>
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const ROLES = ["CUSTOMER", "DELIVERY_PERSON", "ADMIN"];
const USUARIOS_INICIALES = [
  { username: "cliente", email: "cliente@jd-delivery.local", role: "CUSTOMER" },
  { username: "repartidor", email: "repartidor@jd-delivery.local", role: "DELIVERY_PERSON" },
  { username: "admin", email: "admin@admin.com", role: "ADMIN" },
];

const buscar = (clave) =>
  /^\d+$/.test(clave)
    ? prisma.user.findUnique({ where: { id: Number(clave) } })
    : prisma.user.findUnique({ where: { email: clave.toLowerCase() } });

const listar = async () => {
  const usuarios = await prisma.user.findMany({
    select: { id: true, username: true, email: true, role: true, active: true },
    orderBy: { id: "asc" },
  });
  console.table(usuarios);
};

const comandos = {
  listar,

  // Para scripts (run-docker.ps1): imprime "si" o "no"
  async "hay-admin"() {
    const cantidad = await prisma.user.count({ where: { role: "ADMIN" } });
    console.log(cantidad > 0 ? "si" : "no");
  },

  async "hay-iniciales"() {
    const encontrados = await Promise.all(
      USUARIOS_INICIALES.map((inicial) =>
        prisma.user.findFirst({
          where: {
            OR: [{ username: inicial.username }, { email: inicial.email }],
          },
          select: { role: true },
        })
      )
    );
    console.log(
      encontrados.every((usuario, indice) => usuario?.role === USUARIOS_INICIALES[indice].role)
        ? "si"
        : "no"
    );
  },

  async "crear-admin"(username, email, password) {
    if (!username || !email || !password) {
      throw new Error("Uso: crear-admin <usuario> <correo> <contraseña>");
    }
    if (password.length < 6) throw new Error("La contraseña debe tener al menos 6 caracteres");

    const admin = await prisma.user.create({
      data: {
        username,
        email: email.toLowerCase(),
        password: await bcrypt.hash(password, 12),
        role: "ADMIN",
      },
    });
    console.log(`Administrador creado: #${admin.id} ${admin.username} <${admin.email}>`);
  },

  async "crear-iniciales"() {
    const password = process.env.INITIAL_USERS_PASSWORD;
    if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
      throw new Error("Configura INITIAL_USERS_PASSWORD con una contraseña de 8 a 72 bytes.");
    }

    for (const inicial of USUARIOS_INICIALES) {
      const existente = await prisma.user.findFirst({
        where: {
          OR: [
            { username: inicial.username },
            { email: inicial.email },
          ],
        },
      });

      if (existente) {
        if (existente.role !== inicial.role) {
          throw new Error(
            `La cuenta ${inicial.username} ya existe con el rol ${existente.role}; no se modificó.`
          );
        }
        console.log(`La cuenta ${inicial.username} ya existe; se conserva sin cambios.`);
        continue;
      }

      const usuario = await prisma.user.create({
        data: {
          ...inicial,
          password: await bcrypt.hash(password, 12),
        },
      });
      console.log(`Cuenta inicial creada: #${usuario.id} ${usuario.username} (${usuario.role})`);
    }
  },

  async rol(clave, rol) {
    if (!clave || !ROLES.includes(rol)) {
      throw new Error(`Uso: rol <correo|id> <${ROLES.join("|")}>`);
    }
    const usuario = await buscar(clave);
    if (!usuario) throw new Error(`No existe el usuario ${clave}`);

    await prisma.user.update({ where: { id: usuario.id }, data: { role: rol } });
    console.log(`${usuario.username} ahora es ${rol}`);
  },

  async eliminar(clave) {
    if (!clave) throw new Error("Uso: eliminar <correo|id>");
    const usuario = await buscar(clave);
    if (!usuario) throw new Error(`No existe el usuario ${clave}`);

    await prisma.user.delete({ where: { id: usuario.id } });
    console.log(`Usuario eliminado: #${usuario.id} ${usuario.username}`);
    console.log("Sus pedidos y entregas siguen en las otras bases (order/delivery).");
  },
};

const [comando = "listar", ...args] = process.argv.slice(2);

try {
  if (!comandos[comando]) {
    throw new Error(`Comando desconocido "${comando}". Usa: ${Object.keys(comandos).join(", ")}`);
  }
  await comandos[comando](...args);
  if (!["listar", "hay-admin", "hay-iniciales"].includes(comando)) await listar();
} catch (error) {
  console.error(error.code === "P2002" ? "Ese usuario o correo ya existe" : error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
