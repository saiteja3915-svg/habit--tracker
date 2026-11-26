import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { fromNodeHeaders } from "better-auth/node";
import type { Request } from "express";
import type { EmailService } from "./email.js";

function resolveAuthSecret(dataDir?: string): string {
  if (process.env.BETTER_AUTH_SECRET && process.env.BETTER_AUTH_SECRET.length >= 32) {
    return process.env.BETTER_AUTH_SECRET;
  }
  if (!dataDir) {
    return crypto.randomBytes(32).toString("hex");
  }
  const secretFile = path.join(dataDir, ".auth-secret");
  fs.mkdirSync(dataDir, { recursive: true });
  if (fs.existsSync(secretFile)) {
    const existing = fs.readFileSync(secretFile, "utf8").trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(secretFile, generated, { encoding: "utf8", mode: 0o600 });
  return generated;
}

export interface CreateAuthConfig {
  db: DatabaseSync;
  baseURL: string;
  trustedOrigins?: string[];
  emailService: EmailService;
  dataDir?: string;
  disableRateLimit?: boolean;
  resetPasswordTokenExpiresIn?: number;
}

export async function createBetterAuth(config: CreateAuthConfig) {
  const secret = resolveAuthSecret(config.dataDir);
  const options: BetterAuthOptions = {
    database: config.db,
    secret,
    baseURL: config.baseURL,
    trustedOrigins: config.trustedOrigins ?? [
      config.baseURL,
      "http://localhost:5173",
      "http://localhost:3000",
    ],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: config.resetPasswordTokenExpiresIn ?? 1800,
      async sendResetPassword({ user, url }) {
        await config.emailService.sendPasswordReset({
          to: user.email,
          resetUrl: url,
        });
      },
    },
    user: {
      deleteUser: {
        enabled: true,
      },
    },
    rateLimit: {
      enabled: !config.disableRateLimit,
      window: 60,
      max: 20,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 10 },
        "/request-password-reset": { window: 60, max: 5 },
        "/reset-password": { window: 60, max: 10 },
      },
    },
    advanced: {
      useSecureCookies: process.env.NODE_ENV === "production",
      cookiePrefix: "gentle_habits",
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
      },
      ipAddress: {
        ipAddressHeaders: ["x-forwarded-for", "x-real-ip", "cf-connecting-ip"],
      },
    },
    logger: {
      disabled: process.env.NODE_ENV === "test",
    },
  };

  const { runMigrations } = await getMigrations(options);
  await runMigrations();

  return betterAuth(options);
}

export type AuthInstance = Awaited<ReturnType<typeof createBetterAuth>>;

export async function getRequestSession(auth: AuthInstance, req: Request) {
  return auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
  });
}
