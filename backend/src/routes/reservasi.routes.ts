import { Router } from "express";
import {
  createReservasi,
  listReservasiSaya,
  listReservasiAdmin,
  approveReservasi,
  rejectReservasi,
  checkinReservasi,
  cancelReservasi,
} from "../controllers/reservasi.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";

const router = Router();

router.post("/", requireAuth, createReservasi);
router.post("/checkin", requireAuth, checkinReservasi);
router.get("/saya", requireAuth, listReservasiSaya);
router.get("/", requireAuth, requireRole("ADMIN"), listReservasiAdmin);
router.put("/:id/approve", requireAuth, requireRole("ADMIN"), approveReservasi);
router.put("/:id/reject", requireAuth, requireRole("ADMIN"), rejectReservasi);
router.put("/:id/cancel", requireAuth, cancelReservasi);

export default router;
