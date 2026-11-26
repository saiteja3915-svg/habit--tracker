import fs from "node:fs";
import path from "node:path";

export interface PasswordResetEmailPayload {
  to: string;
  resetUrl: string;
}

export interface EmailService {
  sendPasswordReset(payload: PasswordResetEmailPayload): Promise<void>;
}

/**
 * Writes password reset previews to a local gitignored outbox file in dev mode
 * so tokens are never emitted to stdout or application logs.
 */
export function createDevOutboxEmailService(outboxPath: string): EmailService {
  return {
    async sendPasswordReset(payload: PasswordResetEmailPayload): Promise<void> {
      fs.mkdirSync(path.dirname(outboxPath), { recursive: true });
      let existing: Array<{ to: string; resetUrl: string; createdAt: string }> = [];
      try {
        if (fs.existsSync(outboxPath)) {
          const raw = fs.readFileSync(outboxPath, "utf8");
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            existing = parsed.slice(-19);
          }
        }
      } catch {
        existing = [];
      }
      existing.push({
        to: payload.to,
        resetUrl: payload.resetUrl,
        createdAt: new Date().toISOString(),
      });
      fs.writeFileSync(outboxPath, JSON.stringify(existing, null, 2), "utf8");
    },
  };
}
