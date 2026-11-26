import type { DatabaseSync } from "node:sqlite";
import { Router } from "express";
import { getTodayInTimezone, isValidISODate } from "../../shared/dates.js";
import { computeProgress } from "../../shared/progress.js";
import {
  getOrCreateUserSettings,
  getUserCheckins,
  getUserHabits,
} from "../store.js";
import type { AuthenticatedRequest } from "./middleware.js";

export function createProgressRouter(db: DatabaseSync, getNow: () => Date): Router {
  const router = Router();

  router.get("/", (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const settings = getOrCreateUserSettings(db, userId);
    const userToday = getTodayInTimezone(settings.timezone, getNow());

    const mode = req.query.mode === "month" ? "month" : "week";
    const anchorDate =
      typeof req.query.date === "string" && req.query.date.length > 0
        ? req.query.date
        : userToday;

    if (!isValidISODate(anchorDate)) {
      res.status(400).json({ error: "Invalid date format" });
      return;
    }

    const habits = getUserHabits(db, userId);
    const checkins = getUserCheckins(db, userId);

    const progress = computeProgress({
      mode,
      anchorDate,
      userToday,
      weekStart: settings.weekStart,
      habits,
      checkins,
    });

    res.json(progress);
  });

  return router;
}
