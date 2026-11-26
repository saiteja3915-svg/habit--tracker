import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { toNodeHandler } from "better-auth/node";
import express, { type Express } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { createBetterAuth } from "./auth.js";
import { initAppSchema, openDatabase } from "./db.js";
import { createDevOutboxEmailService, type EmailService } from "./email.js";
import { createHabitsRouter } from "./routes/habits.js";
import { createRequireAuth } from "./routes/middleware.js";
import { createProgressRouter } from "./routes/progress.js";
import { createSettingsRouter } from "./routes/settings.js";
import { createTodayRouter } from "./routes/today.js";

export interface CreateAppOptions {
  dbPath?: string;
  db?: DatabaseSync;
  baseURL?: string;
  trustedOrigins?: string[];
  emailService?: EmailService;
  dataDir?: string;
  disableRateLimit?: boolean;
  resetPasswordTokenExpiresIn?: number;
  getNow?: () => Date;
  clientDistDir?: string;
}

export async function createApp(options: CreateAppOptions = {}): Promise<{
  app: Express;
  db: DatabaseSync;
}> {
  const dataDir =
    options.dataDir ?? path.resolve(process.cwd(), "data");
  const dbPath =
    options.dbPath ?? path.join(dataDir, "app.db");
  const db = options.db ?? openDatabase(dbPath);
  const baseURL = options.baseURL ?? process.env.BASE_URL ?? "http://localhost:3000";
  const emailService =
    options.emailService ??
    createDevOutboxEmailService(path.join(dataDir, "dev-outbox.json"));
  const getNow = options.getNow ?? (() => new Date());

  const auth = await createBetterAuth({
    db,
    baseURL,
    trustedOrigins: options.trustedOrigins,
    emailService,
    dataDir: dbPath === ":memory:" ? undefined : dataDir,
    disableRateLimit: options.disableRateLimit,
    resetPasswordTokenExpiresIn: options.resetPasswordTokenExpiresIn,
  });

  initAppSchema(db);

  const app = express();
  app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy:
        process.env.NODE_ENV === "production"
          ? {
              directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                imgSrc: ["'self'", "data:"],
                connectSrc: ["'self'"],
              },
            }
          : false,
    })
  );

  // Rate limit authentication attempts & sensitive endpoints
  const sensitiveAuthLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 15,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: () => Boolean(options.disableRateLimit),
    message: {
      error: "Too many attempts right now. Please pause a moment and try again.",
    },
  });

  app.use("/api/auth/sign-in", sensitiveAuthLimiter);
  app.use("/api/auth/sign-up", sensitiveAuthLimiter);
  app.use("/api/auth/request-password-reset", sensitiveAuthLimiter);
  app.use("/api/auth/reset-password", sensitiveAuthLimiter);

  // Mount better-auth BEFORE express.json() so it reads the raw request stream
  const authHandler = toNodeHandler(auth);
  app.all("/api/auth/*splat", (req, res, next) => {
    void authHandler(req, res).catch(next);
  });

  app.use(express.json({ limit: "256kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  const requireAuth = createRequireAuth(auth);

  app.use("/api/habits", requireAuth, createHabitsRouter(db, getNow));
  app.use("/api", requireAuth, createTodayRouter(db, getNow));
  app.use("/api/progress", requireAuth, createProgressRouter(db, getNow));
  app.use("/api/account/delete", sensitiveAuthLimiter);
  app.use("/api", requireAuth, createSettingsRouter(db, auth));

  // Serve built frontend in production or when dist/client exists
  const clientDistDir =
    options.clientDistDir ?? path.resolve(process.cwd(), "dist", "client");
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get("*splat", (req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, "index.html"));
    });
  }

  // Generic error handler — never log request bodies, passwords, tokens, or notes
  app.use(
    (
      _err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      res.status(500).json({ error: "Something went wrong. Please try again." });
    }
  );

  return { app, db };
}
