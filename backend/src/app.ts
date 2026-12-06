import express, { Express } from "express";
import cors from "cors";
import authRoutes from "./routes/auth.routes";
import ruangRoutes from "./routes/ruang.routes";
import reservasiRoutes from "./routes/reservasi.routes";
import dashboardRoutes from "./routes/dashboard.routes";

function createApp(): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use("/api/auth", authRoutes);
  app.use("/api/ruang", ruangRoutes);
  app.use("/api/reservasi", reservasiRoutes);
  app.use("/api/dashboard", dashboardRoutes);

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  return app;
}

export default createApp;
