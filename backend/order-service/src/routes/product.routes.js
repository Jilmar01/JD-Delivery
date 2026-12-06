import { Router } from "express";
import { authorize, requireAuth } from "../middleware/auth.middleware.js";
import { ROLES } from "../constants/roles.js";

import {
  createProduct,
  getAllProducts,
  getProductById,
  updateProduct,
  updateProductStock,
  deleteProduct,
} from "../controllers/product.controller.js";

const router = Router();

// Ver productos es público (catálogo); crearlos, editarlos o borrarlos solo el admin.
const soloAdmin = [requireAuth, authorize(ROLES.ADMIN)];

// Endpoint /api/products

// Crear producto
router.post("/", ...soloAdmin, createProduct);

// Listar productos
router.get("/", getAllProducts);

// Obtener productos por ID
router.get("/:id", getProductById);

// Actualizar producto
router.put("/:id", ...soloAdmin, updateProduct);

// Actualizar stock
router.patch("/:id/stock", ...soloAdmin, updateProductStock);

// Eliminar producto
router.delete("/:id", ...soloAdmin, deleteProduct);

export default router;