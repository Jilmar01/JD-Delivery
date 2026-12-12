import { Router } from "express";
import {
  canjearGoogle,
  callbackGoogle,
  estadoGoogle,
  iniciarGoogle,
  registrarGoogle,
} from "../controllers/google.controller.js";

const router = Router();

// Endpoints /api/auth/google (OAuth 2.0)
router.get("/google", iniciarGoogle);
router.get("/google/status", estadoGoogle);
router.get("/google/callback", callbackGoogle);
router.post("/google/exchange", canjearGoogle);
router.post("/google/register", registrarGoogle);

export default router;
