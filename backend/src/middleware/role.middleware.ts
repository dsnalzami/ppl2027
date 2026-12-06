import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "./auth.middleware";

export function requireRole(role: "ADMIN" | "MAHASISWA") {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: "Token autentikasi tidak ditemukan." });
      return;
    }

    if (req.user.role !== role) {
      res.status(403).json({ message: "Anda tidak memiliki akses untuk melakukan aksi ini." });
      return;
    }

    next();
  };
}
