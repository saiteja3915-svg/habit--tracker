import type { DatabaseSync } from "node:sqlite";
import { Router } from "express";
import { getTodayInTimezone, isValidISODate } from "../../shared/dates.js";
import {
  computeGentleInsight,
  getInactiveKindOnDate,
  isHabitScheduledOnDate,
} from "../../shared/progress.js";
import type { TodayHabitItem, TodayResponse } from "../../shared/types.js";
import {
  getDailyNote,
  getOrCreateUserSettings,
  getUserCheckins,
  getUserHabits,
  upsertCheckin,
  upsertDailyNote,
} from "../store.js";
import { checkinSchema, isoDateSchema, noteSchema } from "../validation.js";
import type { AuthenticatedRequest } from "./middleware.js";

export function createTodayRouter(db: DatabaseSync, getNow: () => Date): Router {
  const router = Router();

  router.get("/today", (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const settings = getOrCreateUserSettings(db, userId);
    const userToday = getTodayInTimezone(settings.timezone, getNow());

    const queryDate =
      typeof req.query.date === "string" && req.query.date.length > 0
        ? req.query.date
        : userToday;

    if (!isValidISODate(queryDate)) {
      res.status(400).json({ error: "Invalid date format" });
      return;
    }
    if (queryDate > userToday) {
      res.status(400).json({ error: "Future dates cannot be checked in." });
      return;
    }

    const habits = getUserHabits(db, userId);
    const checkins = getUserCheckins(db, userId);
    const checkinMap = new Map<string, boolean>();
    for (const c of checkins) {
      if (c.date === queryDate) {
        checkinMap.set(c.habitId, c.completed);
      }
    }

    const items: TodayHabitItem[] = [];
    for (const habit of habits) {
      const scheduledOnDate = isHabitScheduledOnDate(habit, queryDate);
      const completed = checkinMap.get(habit.id) ?? false;
      const inactiveKindOnDate = getInactiveKindOnDate(habit, queryDate);

      // Show if scheduled on this date OR already has a check-in recorded on this date
      if (scheduledOnDate || checkinMap.has(habit.id)) {
        items.push({
          habit,
          scheduledOnDate,
          completed,
          inactiveKindOnDate,
        });
      }
    }

    const scheduledItems = items.filter((i) => i.scheduledOnDate);
    const scheduledCount = scheduledItems.length;
    const completedCount = scheduledItems.filter((i) => i.completed).length;

    const noteRecord = getDailyNote(db, userId, queryDate);
    const isToday = queryDate === userToday;

    const payload: TodayResponse = {
      date: queryDate,
      userToday,
      isToday,
      hasAnyHabits: habits.length > 0,
      scheduledCount,
      completedCount,
      items,
      pausedHabits: habits.filter((h) => h.status === "paused"),
      archivedHabits: habits.filter((h) => h.status === "archived"),
      note: {
        date: queryDate,
        content: noteRecord?.content ?? "",
        updatedAt: noteRecord?.updatedAt ?? null,
      },
      insight: isToday
        ? computeGentleInsight({ habits, checkins, userToday })
        : null,
    };

    res.json(payload);
  });

  router.put("/checkins", (req: AuthenticatedRequest, res) => {
    const parsed = checkinSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid check-in payload",
      });
      return;
    }

    const userId = req.authUser!.id;
    const settings = getOrCreateUserSettings(db, userId);
    const userToday = getTodayInTimezone(settings.timezone, getNow());

    if (parsed.data.date > userToday) {
      res.status(400).json({ error: "Future dates cannot be checked in." });
      return;
    }

    const record = upsertCheckin(db, {
      userId,
      habitId: parsed.data.habitId,
      date: parsed.data.date,
      completed: parsed.data.completed,
    });

    if (!record) {
      res.status(404).json({ error: "Habit not found" });
      return;
    }

    res.json({ checkin: record });
  });

  router.put("/notes/:date", (req: AuthenticatedRequest, res) => {
    const dateParsed = isoDateSchema.safeParse(req.params.date);
    if (!dateParsed.success) {
      res.status(400).json({ error: "Invalid date format" });
      return;
    }

    const bodyParsed = noteSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      res.status(400).json({
        error: bodyParsed.error.issues[0]?.message ?? "Invalid note content",
      });
      return;
    }

    const userId = req.authUser!.id;
    const settings = getOrCreateUserSettings(db, userId);
    const userToday = getTodayInTimezone(settings.timezone, getNow());

    if (dateParsed.data > userToday) {
      res.status(400).json({ error: "Cannot save notes for future dates." });
      return;
    }

    const note = upsertDailyNote(db, userId, dateParsed.data, bodyParsed.data.content);
    res.json({ note });
  });

  return router;
}
