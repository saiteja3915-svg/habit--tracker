import type { DatabaseSync } from "node:sqlite";
import { Router } from "express";
import { addDays, getTodayInTimezone } from "../../shared/dates.js";
import {
  createHabit,
  deleteHabitPermanently,
  dismissHabitInsight,
  getOrCreateUserSettings,
  getUserHabits,
  setHabitState,
  updateHabit,
} from "../store.js";
import { createHabitSchema, updateHabitSchema } from "../validation.js";
import type { AuthenticatedRequest } from "./middleware.js";

export function createHabitsRouter(db: DatabaseSync, getNow: () => Date): Router {
  const router = Router();

  router.get("/", (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const habits = getUserHabits(db, userId);
    res.json({ habits });
  });

  router.post("/", (req: AuthenticatedRequest, res) => {
    const parsed = createHabitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid habit data",
      });
      return;
    }

    const userId = req.authUser!.id;
    const settings = getOrCreateUserSettings(db, userId);
    const createdDate = getTodayInTimezone(settings.timezone, getNow());

    const habit = createHabit(db, {
      userId,
      name: parsed.data.name,
      goal: parsed.data.goal ?? null,
      scheduleType: parsed.data.scheduleType,
      weekdays: parsed.data.weekdays,
      createdDate,
    });

    res.status(201).json({ habit });
  });

  router.patch("/:id", (req: AuthenticatedRequest, res) => {
    const parsed = updateHabitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid habit update",
      });
      return;
    }

    const userId = req.authUser!.id;
    const settings = getOrCreateUserSettings(db, userId);
    const userToday = getTodayInTimezone(settings.timezone, getNow());

    const habit = updateHabit(db, {
      userId,
      habitId: String(req.params.id),
      userToday,
      name: parsed.data.name,
      goal: parsed.data.goal,
      scheduleType: parsed.data.scheduleType,
      weekdays: parsed.data.weekdays,
    });

    if (!habit) {
      res.status(404).json({ error: "Habit not found" });
      return;
    }

    res.json({ habit });
  });

  for (const action of ["pause", "resume", "archive", "restore"] as const) {
    router.post(`/:id/${action}`, (req: AuthenticatedRequest, res) => {
      const userId = req.authUser!.id;
      const settings = getOrCreateUserSettings(db, userId);
      const userToday = getTodayInTimezone(settings.timezone, getNow());

      const habit = setHabitState(db, {
        userId,
        habitId: String(req.params.id),
        userToday,
        action,
      });

      if (!habit) {
        res.status(404).json({ error: "Habit not found" });
        return;
      }

      res.json({ habit });
    });
  }

  router.post("/:id/dismiss-insight", (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const settings = getOrCreateUserSettings(db, userId);
    const userToday = getTodayInTimezone(settings.timezone, getNow());
    const until = addDays(userToday, 7);

    const updated = dismissHabitInsight(db, userId, String(req.params.id), until);
    if (!updated) {
      res.status(404).json({ error: "Habit not found" });
      return;
    }

    res.json({ ok: true, dismissedUntil: until });
  });

  router.delete("/:id", (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const deleted = deleteHabitPermanently(db, userId, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: "Habit not found" });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
