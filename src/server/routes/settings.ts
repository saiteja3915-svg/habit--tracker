import type { DatabaseSync } from "node:sqlite";
import { fromNodeHeaders } from "better-auth/node";
import { Router } from "express";
import type { AuthInstance } from "../auth.js";
import {
  getOrCreateUserSettings,
  getUserCheckins,
  getUserHabits,
  getUserNotes,
  updateUserSettings,
} from "../store.js";
import { deleteAccountSchema, updateSettingsSchema } from "../validation.js";
import type { AuthenticatedRequest } from "./middleware.js";

function csvEscape(val: string | number | boolean | null | undefined): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function createSettingsRouter(
  db: DatabaseSync,
  auth: AuthInstance
): Router {
  const router = Router();

  router.get("/settings", (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const settings = getOrCreateUserSettings(db, user.id);
    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
      settings,
    });
  });

  router.put("/settings", (req: AuthenticatedRequest, res) => {
    const parsed = updateSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid settings",
      });
      return;
    }

    const settings = updateUserSettings(db, req.authUser!.id, parsed.data);
    res.json({ settings });
  });

  router.get("/export", (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const settings = getOrCreateUserSettings(db, user.id);
    const habits = getUserHabits(db, user.id);
    const checkins = getUserCheckins(db, user.id);
    const notes = getUserNotes(db, user.id);

    const format = req.query.format === "csv" ? "csv" : "json";

    if (format === "csv") {
      const habitMap = new Map(habits.map((h) => [h.id, h]));
      const lines: string[] = [
        ["record_type", "date", "habit_name", "habit_status", "completed", "note_or_goal"].join(","),
      ];

      for (const h of habits) {
        lines.push(
          [
            "habit",
            h.createdDate,
            csvEscape(h.name),
            h.status,
            "",
            csvEscape(h.goal ?? ""),
          ].join(",")
        );
      }

      for (const c of checkins) {
        const h = habitMap.get(c.habitId);
        lines.push(
          [
            "checkin",
            c.date,
            csvEscape(h?.name ?? c.habitId),
            h?.status ?? "",
            c.completed ? "true" : "false",
            "",
          ].join(",")
        );
      }

      for (const n of notes) {
        lines.push(
          ["note", n.date, "", "", "", csvEscape(n.content)].join(",")
        );
      }

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="habit-tracker-export.csv"`
      );
      res.send(lines.join("\n"));
      return;
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      account: {
        email: user.email,
        name: user.name,
      },
      settings: {
        timezone: settings.timezone,
        weekStart: settings.weekStart,
        remindersEnabled: settings.remindersEnabled,
        reminderTime: settings.reminderTime,
        reminderShowDetails: settings.reminderShowDetails,
      },
      habits: habits.map((h) => ({
        id: h.id,
        name: h.name,
        goal: h.goal,
        status: h.status,
        createdDate: h.createdDate,
        schedules: h.schedules.map((s) => ({
          scheduleType: s.scheduleType,
          weekdays: s.weekdays,
          effectiveFrom: s.effectiveFrom,
        })),
        inactivePeriods: h.inactivePeriods.map((p) => ({
          kind: p.kind,
          startDate: p.startDate,
          endDate: p.endDate,
        })),
      })),
      checkins: checkins.map((c) => ({
        habitId: c.habitId,
        date: c.date,
        completed: c.completed,
        updatedAt: c.updatedAt,
      })),
      notes: notes.map((n) => ({
        date: n.date,
        content: n.content,
        updatedAt: n.updatedAt,
      })),
    };

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="habit-tracker-export.json"`
    );
    res.json(payload);
  });

  router.post("/account/delete", async (req: AuthenticatedRequest, res) => {
    const parsed = deleteAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Please enter your password and type DELETE to confirm.",
      });
      return;
    }

    try {
      const response = await auth.api.deleteUser({
        body: { password: parsed.data.password },
        headers: fromNodeHeaders(req.headers),
        asResponse: true,
      });

      if (!response.ok) {
        res.status(400).json({
          error: "Password did not match. Your account was not deleted.",
        });
        return;
      }

      // Forward Set-Cookie headers that clear the session cookie
      const setCookie = response.headers.get("set-cookie");
      if (setCookie) {
        res.setHeader("Set-Cookie", setCookie);
      }

      res.json({ ok: true });
    } catch {
      res.status(400).json({
        error: "Could not verify password. Your account was not deleted.",
      });
    }
  });

  return router;
}
