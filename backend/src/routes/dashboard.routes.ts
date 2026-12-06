import { Router } from "express";
import { getDashboardUtilisasi } from "../controllers/dashboard.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";

const router = Router();

router.get("/utilisasi", requireAuth, requireRole("ADMIN"), getDashboardUtilisasi);

export default router;
