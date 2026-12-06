import { Router } from "express";
import { createRuang, listRuang, updateRuang, getJadwalRuang } from "../controllers/ruang.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";

const router = Router();

router.get("/", requireAuth, listRuang);
router.get("/:id/jadwal", requireAuth, getJadwalRuang);
router.post("/", requireAuth, requireRole("ADMIN"), createRuang);
router.put("/:id", requireAuth, requireRole("ADMIN"), updateRuang);

export default router;
