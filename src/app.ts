import path from "node:path";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";

const env = {
  NODE_ENV: process.env.NODE_ENV ?? "development",
};

const localOrigins = env.NODE_ENV === "development" ? "http://localhost:3000,http://127.0.0.1:3000" : "";
const corsOrigins = (process.env.CORS_ORIGINS ?? localOrigins)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import routes from "./routes";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );
  app.use(
    cors({
      origin: corsOrigins,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    }),
  );
  app.use((req, res, next) => {
    if (
      req.path.startsWith("/api/v1/submissions/public") ||
      req.path.startsWith("/api/v1/admin/uploads/product-images") ||
      req.path.startsWith("/api/v1/admin/uploads/product-preview")
    ) {
      next();
      return;
    }
    express.json({ limit: "2mb" })(req, res, next);
  });
  app.use(express.urlencoded({ extended: true }));
  app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));

  if (env.NODE_ENV !== "test") {
    app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));
  }

  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "LPPM Store API",
      data: { docs: "/api/v1/health" },
    });
  });

  app.use("/api/v1", routes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
