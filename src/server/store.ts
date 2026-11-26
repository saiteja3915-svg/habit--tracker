import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { addDays } from "../shared/dates.js";
import type {
  DailyNoteRecord,
  HabitCheckinRecord,
  HabitInactivePeriod,
  HabitRecord,
  HabitScheduleSegment,
  ScheduleType,
  UserSettings,
  WeekStart,
} from "../shared/types.js";

const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

export function getOrCreateUserSettings(
  db: DatabaseSync,
  userId: string
): UserSettings {
  const row = db
    .prepare(
      `SELECT user_id, timezone, week_start, reminders_enabled, reminder_time, reminder_show_details
       FROM user_settings WHERE user_id = ?`
    )
    .get(userId) as
    | {
        user_id: string;
        timezone: string;
        week_start: WeekStart;
        reminders_enabled: number;
        reminder_time: string;
        reminder_show_details: number;
      }
    | undefined;

  if (row) {
    return {
      userId: row.user_id,
      timezone: row.timezone,
      weekStart: row.week_start,
      remindersEnabled: row.reminders_enabled === 1,
      reminderTime: row.reminder_time,
      reminderShowDetails: row.reminder_show_details === 1,
    };
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO user_settings (user_id, timezone, week_start, reminders_enabled, reminder_time, reminder_show_details, updated_at)
     VALUES (?, 'UTC', 'monday', 0, '09:00', 0, ?)`
  ).run(userId, now);

  return {
    userId,
    timezone: "UTC",
    weekStart: "monday",
    remindersEnabled: false,
    reminderTime: "09:00",
    reminderShowDetails: false,
  };
}

export function updateUserSettings(
  db: DatabaseSync,
  userId: string,
  patch: Partial<Omit<UserSettings, "userId">>
): UserSettings {
  const current = getOrCreateUserSettings(db, userId);
  const next: UserSettings = {
    userId,
    timezone: patch.timezone ?? current.timezone,
    weekStart: patch.weekStart ?? current.weekStart,
    remindersEnabled: patch.remindersEnabled ?? current.remindersEnabled,
    reminderTime: patch.reminderTime ?? current.reminderTime,
    reminderShowDetails: patch.reminderShowDetails ?? current.reminderShowDetails,
  };
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE user_settings
     SET timezone = ?, week_start = ?, reminders_enabled = ?, reminder_time = ?, reminder_show_details = ?, updated_at = ?
     WHERE user_id = ?`
  ).run(
    next.timezone,
    next.weekStart,
    next.remindersEnabled ? 1 : 0,
    next.reminderTime,
    next.reminderShowDetails ? 1 : 0,
    now,
    userId
  );
  return next;
}

function hydrateHabits(
  db: DatabaseSync,
  habitRows: Array<{
    id: string;
    user_id: string;
    name: string;
    goal: string | null;
    status: "active" | "paused" | "archived";
    created_date: string;
    dismissed_insight_until: string | null;
    created_at: string;
    updated_at: string;
    archived_at: string | null;
  }>,
  userId: string
): HabitRecord[] {
  if (habitRows.length === 0) return [];

  const schedRows = db
    .prepare(
      `SELECT id, habit_id, schedule_type, weekdays_json, effective_from, created_at
       FROM habit_schedules WHERE user_id = ? ORDER BY effective_from ASC`
    )
    .all(userId) as Array<{
    id: string;
    habit_id: string;
    schedule_type: ScheduleType;
    weekdays_json: string;
    effective_from: string;
    created_at: string;
  }>;

  const inactiveRows = db
    .prepare(
      `SELECT id, habit_id, kind, start_date, end_date, created_at
       FROM habit_inactive_periods WHERE user_id = ? ORDER BY start_date ASC`
    )
    .all(userId) as Array<{
    id: string;
    habit_id: string;
    kind: "paused" | "archived";
    start_date: string;
    end_date: string | null;
    created_at: string;
  }>;

  const schedByHabit = new Map<string, HabitScheduleSegment[]>();
  for (const s of schedRows) {
    const list = schedByHabit.get(s.habit_id) ?? [];
    list.push({
      id: s.id,
      habitId: s.habit_id,
      scheduleType: s.schedule_type,
      weekdays: JSON.parse(s.weekdays_json) as number[],
      effectiveFrom: s.effective_from,
      createdAt: s.created_at,
    });
    schedByHabit.set(s.habit_id, list);
  }

  const inactiveByHabit = new Map<string, HabitInactivePeriod[]>();
  for (const p of inactiveRows) {
    const list = inactiveByHabit.get(p.habit_id) ?? [];
    list.push({
      id: p.id,
      habitId: p.habit_id,
      kind: p.kind,
      startDate: p.start_date,
      endDate: p.end_date,
      createdAt: p.created_at,
    });
    inactiveByHabit.set(p.habit_id, list);
  }

  return habitRows.map((h) => ({
    id: h.id,
    userId: h.user_id,
    name: h.name,
    goal: h.goal,
    status: h.status,
    createdDate: h.created_date,
    dismissedInsightUntil: h.dismissed_insight_until,
    createdAt: h.created_at,
    updatedAt: h.updated_at,
    archivedAt: h.archived_at,
    schedules: schedByHabit.get(h.id) ?? [],
    inactivePeriods: inactiveByHabit.get(h.id) ?? [],
  }));
}

export function getUserHabits(db: DatabaseSync, userId: string): HabitRecord[] {
  const rows = db
    .prepare(
      `SELECT id, user_id, name, goal, status, created_date, dismissed_insight_until, created_at, updated_at, archived_at
       FROM habits WHERE user_id = ? ORDER BY created_at ASC`
    )
    .all(userId) as Array<{
    id: string;
    user_id: string;
    name: string;
    goal: string | null;
    status: "active" | "paused" | "archived";
    created_date: string;
    dismissed_insight_until: string | null;
    created_at: string;
    updated_at: string;
    archived_at: string | null;
  }>;
  return hydrateHabits(db, rows, userId);
}

export function getOwnedHabit(
  db: DatabaseSync,
  userId: string,
  habitId: string
): HabitRecord | null {
  const rows = db
    .prepare(
      `SELECT id, user_id, name, goal, status, created_date, dismissed_insight_until, created_at, updated_at, archived_at
       FROM habits WHERE id = ? AND user_id = ?`
    )
    .all(habitId, userId) as Array<{
    id: string;
    user_id: string;
    name: string;
    goal: string | null;
    status: "active" | "paused" | "archived";
    created_date: string;
    dismissed_insight_until: string | null;
    created_at: string;
    updated_at: string;
    archived_at: string | null;
  }>;
  return hydrateHabits(db, rows, userId)[0] ?? null;
}

export function createHabit(
  db: DatabaseSync,
  params: {
    userId: string;
    name: string;
    goal: string | null;
    scheduleType: ScheduleType;
    weekdays?: number[];
    createdDate: string;
  }
): HabitRecord {
  const habitId = crypto.randomUUID();
  const schedId = crypto.randomUUID();
  const now = new Date().toISOString();
  const weekdays =
    params.scheduleType === "daily"
      ? ALL_WEEKDAYS
      : params.weekdays && params.weekdays.length > 0
      ? params.weekdays
      : ALL_WEEKDAYS;

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO habits (id, user_id, name, goal, status, created_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', ?, ?, ?)`
    ).run(habitId, params.userId, params.name, params.goal, params.createdDate, now, now);

    db.prepare(
      `INSERT INTO habit_schedules (id, habit_id, user_id, schedule_type, weekdays_json, effective_from, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      schedId,
      habitId,
      params.userId,
      params.scheduleType,
      JSON.stringify(weekdays),
      params.createdDate,
      now
    );

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return getOwnedHabit(db, params.userId, habitId)!;
}

export function updateHabit(
  db: DatabaseSync,
  params: {
    userId: string;
    habitId: string;
    userToday: string;
    name?: string;
    goal?: string | null;
    scheduleType?: ScheduleType;
    weekdays?: number[];
  }
): HabitRecord | null {
  const existing = getOwnedHabit(db, params.userId, params.habitId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextName = params.name ?? existing.name;
  const nextGoal = params.goal !== undefined ? params.goal : existing.goal;

  db.exec("BEGIN");
  try {
    db.prepare(
      `UPDATE habits SET name = ?, goal = ?, updated_at = ? WHERE id = ? AND user_id = ?`
    ).run(nextName, nextGoal, now, params.habitId, params.userId);

    if (params.scheduleType !== undefined) {
      const nextWeekdays =
        params.scheduleType === "daily"
          ? ALL_WEEKDAYS
          : params.weekdays && params.weekdays.length > 0
          ? params.weekdays
          : ALL_WEEKDAYS;

      // Apply schedule changes going forward from userToday without rewriting past history.
      // Any segment starting on or after userToday is replaced; earlier segments remain intact.
      db.prepare(
        `DELETE FROM habit_schedules WHERE habit_id = ? AND user_id = ? AND effective_from >= ?`
      ).run(params.habitId, params.userId, params.userToday);

      db.prepare(
        `INSERT INTO habit_schedules (id, habit_id, user_id, schedule_type, weekdays_json, effective_from, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        params.habitId,
        params.userId,
        params.scheduleType,
        JSON.stringify(nextWeekdays),
        params.userToday,
        now
      );
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return getOwnedHabit(db, params.userId, params.habitId);
}

function hasCompletedCheckinOnDate(
  db: DatabaseSync,
  userId: string,
  habitId: string,
  date: string
): boolean {
  const row = db
    .prepare(
      `SELECT completed FROM habit_checkins WHERE habit_id = ? AND user_id = ? AND date = ?`
    )
    .get(habitId, userId, date) as { completed: number } | undefined;
  return row?.completed === 1;
}

function closeOpenInactivePeriods(
  db: DatabaseSync,
  userId: string,
  habitId: string,
  kind: "paused" | "archived",
  resumeDate: string
): void {
  const openRows = db
    .prepare(
      `SELECT id, start_date FROM habit_inactive_periods
       WHERE habit_id = ? AND user_id = ? AND kind = ? AND end_date IS NULL`
    )
    .all(habitId, userId, kind) as Array<{ id: string; start_date: string }>;

  for (const row of openRows) {
    if (row.start_date >= resumeDate) {
      db.prepare(`DELETE FROM habit_inactive_periods WHERE id = ? AND user_id = ?`).run(
        row.id,
        userId
      );
    } else {
      db.prepare(
        `UPDATE habit_inactive_periods SET end_date = ? WHERE id = ? AND user_id = ?`
      ).run(resumeDate, row.id, userId);
    }
  }
}

export function setHabitState(
  db: DatabaseSync,
  params: {
    userId: string;
    habitId: string;
    userToday: string;
    action: "pause" | "resume" | "archive" | "restore";
  }
): HabitRecord | null {
  const existing = getOwnedHabit(db, params.userId, params.habitId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const completedToday = hasCompletedCheckinOnDate(
    db,
    params.userId,
    params.habitId,
    params.userToday
  );
  // If user already completed today, preserve today's completion and start pause/archive tomorrow
  const effectiveInactiveStart = completedToday
    ? addDays(params.userToday, 1)
    : params.userToday;

  db.exec("BEGIN");
  try {
    if (params.action === "pause" && existing.status === "active") {
      db.prepare(
        `UPDATE habits SET status = 'paused', updated_at = ? WHERE id = ? AND user_id = ?`
      ).run(now, params.habitId, params.userId);
      db.prepare(
        `INSERT INTO habit_inactive_periods (id, habit_id, user_id, kind, start_date, end_date, created_at)
         VALUES (?, ?, ?, 'paused', ?, NULL, ?)`
      ).run(crypto.randomUUID(), params.habitId, params.userId, effectiveInactiveStart, now);
    } else if (params.action === "resume" && existing.status === "paused") {
      closeOpenInactivePeriods(db, params.userId, params.habitId, "paused", params.userToday);
      db.prepare(
        `UPDATE habits SET status = 'active', updated_at = ? WHERE id = ? AND user_id = ?`
      ).run(now, params.habitId, params.userId);
    } else if (params.action === "archive" && existing.status !== "archived") {
      closeOpenInactivePeriods(db, params.userId, params.habitId, "paused", params.userToday);
      db.prepare(
        `UPDATE habits SET status = 'archived', archived_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`
      ).run(now, now, params.habitId, params.userId);
      db.prepare(
        `INSERT INTO habit_inactive_periods (id, habit_id, user_id, kind, start_date, end_date, created_at)
         VALUES (?, ?, ?, 'archived', ?, NULL, ?)`
      ).run(crypto.randomUUID(), params.habitId, params.userId, effectiveInactiveStart, now);
    } else if (params.action === "restore" && existing.status === "archived") {
      closeOpenInactivePeriods(db, params.userId, params.habitId, "archived", params.userToday);
      db.prepare(
        `UPDATE habits SET status = 'active', archived_at = NULL, updated_at = ? WHERE id = ? AND user_id = ?`
      ).run(now, params.habitId, params.userId);
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return getOwnedHabit(db, params.userId, params.habitId);
}

export function deleteHabitPermanently(
  db: DatabaseSync,
  userId: string,
  habitId: string
): boolean {
  const result = db
    .prepare(`DELETE FROM habits WHERE id = ? AND user_id = ?`)
    .run(habitId, userId);
  return Number(result.changes) > 0;
}

export function dismissHabitInsight(
  db: DatabaseSync,
  userId: string,
  habitId: string,
  untilDate: string
): boolean {
  const result = db
    .prepare(
      `UPDATE habits SET dismissed_insight_until = ?, updated_at = ? WHERE id = ? AND user_id = ?`
    )
    .run(untilDate, new Date().toISOString(), habitId, userId);
  return Number(result.changes) > 0;
}

export function getUserCheckins(
  db: DatabaseSync,
  userId: string,
  fromDate?: string,
  toDate?: string
): HabitCheckinRecord[] {
  let sql = `SELECT id, habit_id, user_id, date, completed, updated_at FROM habit_checkins WHERE user_id = ?`;
  const args: string[] = [userId];
  if (fromDate) {
    sql += ` AND date >= ?`;
    args.push(fromDate);
  }
  if (toDate) {
    sql += ` AND date <= ?`;
    args.push(toDate);
  }
  sql += ` ORDER BY date ASC`;

  const rows = db.prepare(sql).all(...args) as Array<{
    id: string;
    habit_id: string;
    user_id: string;
    date: string;
    completed: number;
    updated_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    habitId: r.habit_id,
    userId: r.user_id,
    date: r.date,
    completed: r.completed === 1,
    updatedAt: r.updated_at,
  }));
}

export function upsertCheckin(
  db: DatabaseSync,
  params: {
    userId: string;
    habitId: string;
    date: string;
    completed: boolean;
  }
): HabitCheckinRecord | null {
  const habit = getOwnedHabit(db, params.userId, params.habitId);
  if (!habit) return null;

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO habit_checkins (id, habit_id, user_id, date, completed, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (habit_id, date) DO UPDATE SET
       completed = excluded.completed,
       updated_at = excluded.updated_at`
  ).run(id, params.habitId, params.userId, params.date, params.completed ? 1 : 0, now);

  const row = db
    .prepare(
      `SELECT id, habit_id, user_id, date, completed, updated_at
       FROM habit_checkins WHERE habit_id = ? AND user_id = ? AND date = ?`
    )
    .get(params.habitId, params.userId, params.date) as {
    id: string;
    habit_id: string;
    user_id: string;
    date: string;
    completed: number;
    updated_at: string;
  };

  return {
    id: row.id,
    habitId: row.habit_id,
    userId: row.user_id,
    date: row.date,
    completed: row.completed === 1,
    updatedAt: row.updated_at,
  };
}

export function getDailyNote(
  db: DatabaseSync,
  userId: string,
  date: string
): DailyNoteRecord | null {
  const row = db
    .prepare(
      `SELECT id, user_id, date, content, updated_at FROM daily_notes WHERE user_id = ? AND date = ?`
    )
    .get(userId, date) as
    | {
        id: string;
        user_id: string;
        date: string;
        content: string;
        updated_at: string;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    content: row.content,
    updatedAt: row.updated_at,
  };
}

export function getUserNotes(db: DatabaseSync, userId: string): DailyNoteRecord[] {
  const rows = db
    .prepare(
      `SELECT id, user_id, date, content, updated_at FROM daily_notes WHERE user_id = ? ORDER BY date ASC`
    )
    .all(userId) as Array<{
    id: string;
    user_id: string;
    date: string;
    content: string;
    updated_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    date: r.date,
    content: r.content,
    updatedAt: r.updated_at,
  }));
}

export function upsertDailyNote(
  db: DatabaseSync,
  userId: string,
  date: string,
  content: string
): DailyNoteRecord {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO daily_notes (id, user_id, date, content, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (user_id, date) DO UPDATE SET
       content = excluded.content,
       updated_at = excluded.updated_at`
  ).run(id, userId, date, content, now);

  return getDailyNote(db, userId, date)!;
}
