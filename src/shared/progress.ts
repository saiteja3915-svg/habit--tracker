import {
  addDays,
  formatDateShort,
  formatWeekdayShort,
  getDatesBetween,
  getMonthRange,
  getWeekday,
  getWeekRange,
  formatWeekdaysList,
} from "./dates.js";
import type {
  DailyChartPoint,
  DayCellStatus,
  GentleInsight,
  HabitBreakdownItem,
  HabitCheckinRecord,
  HabitRecord,
  HabitScheduleSegment,
  InactiveKind,
  PeriodComparison,
  ProgressResponse,
  WeekStart,
} from "./types.js";

export function getScheduleForDate(
  habit: HabitRecord,
  date: string
): HabitScheduleSegment | null {
  if (!habit.schedules.length) return null;
  const sorted = [...habit.schedules].sort((a, b) =>
    a.effectiveFrom.localeCompare(b.effectiveFrom)
  );
  let match: HabitScheduleSegment | null = null;
  for (const seg of sorted) {
    if (seg.effectiveFrom <= date) {
      match = seg;
    } else {
      break;
    }
  }
  return match ?? sorted[0];
}

export function getInactiveKindOnDate(
  habit: HabitRecord,
  date: string
): InactiveKind | null {
  for (const p of habit.inactivePeriods) {
    if (p.startDate <= date && (p.endDate === null || date < p.endDate)) {
      return p.kind;
    }
  }
  return null;
}

export function isHabitScheduledOnDate(habit: HabitRecord, date: string): boolean {
  if (date < habit.createdDate) return false;
  if (getInactiveKindOnDate(habit, date) !== null) return false;
  const seg = getScheduleForDate(habit, date);
  if (!seg) return false;
  if (seg.scheduleType === "daily") return true;
  const wd = getWeekday(date);
  return seg.weekdays.includes(wd);
}

export function getDayCellStatus(
  habit: HabitRecord,
  date: string,
  userToday: string,
  completedSet: Set<string>
): DayCellStatus {
  if (date > userToday) return "future";
  if (date < habit.createdDate) return "before_start";
  const inactiveKind = getInactiveKindOnDate(habit, date);
  if (inactiveKind === "paused") return "paused";
  if (inactiveKind === "archived") return "archived";

  const seg = getScheduleForDate(habit, date);
  const wd = getWeekday(date);
  const isScheduled =
    seg !== null &&
    (seg.scheduleType === "daily" || seg.weekdays.includes(wd));

  if (!isScheduled) {
    return "not_scheduled";
  }

  const key = `${habit.id}:${date}`;
  const isCompleted = completedSet.has(key);
  if (isCompleted) return "completed";
  if (date === userToday) return "in_progress_today";
  return "scheduled_incomplete";
}

export function computeHabitStreak(
  habit: HabitRecord,
  userToday: string,
  completedSet: Set<string>
): number {
  if (habit.createdDate > userToday) return 0;

  let streak = 0;
  let cursor = userToday;
  // Walk back up to 3650 days (10 years) safely
  for (let i = 0; i < 3650; i++) {
    if (cursor < habit.createdDate) break;

    const scheduled = isHabitScheduledOnDate(habit, cursor);
    const completed = completedSet.has(`${habit.id}:${cursor}`);

    if (cursor === userToday) {
      if (scheduled && completed) {
        streak += 1;
      }
      // Unfinished today never breaks the streak in the user's timezone
    } else {
      if (scheduled) {
        if (completed) {
          streak += 1;
        } else {
          break;
        }
      }
      // Non-scheduled days (e.g. weekend for MWF habit) and paused days do not break the streak
    }

    cursor = addDays(cursor, -1);
  }

  return streak;
}

export function buildCompletedSet(checkins: HabitCheckinRecord[]): Set<string> {
  const set = new Set<string>();
  for (const c of checkins) {
    if (c.completed) {
      set.add(`${c.habitId}:${c.date}`);
    }
  }
  return set;
}

function summarizeRange(
  habits: HabitRecord[],
  dates: string[],
  completedSet: Set<string>
): { scheduled: number; completed: number } {
  let scheduled = 0;
  let completed = 0;
  for (const d of dates) {
    for (const h of habits) {
      if (isHabitScheduledOnDate(h, d)) {
        scheduled += 1;
        if (completedSet.has(`${h.id}:${d}`)) {
          completed += 1;
        }
      }
    }
  }
  return { scheduled, completed };
}

function computeComparison(
  mode: "week" | "month",
  rangeStart: string,
  finishedDates: string[],
  habits: HabitRecord[],
  completedSet: Set<string>
): PeriodComparison {
  if (finishedDates.length < 2) {
    return {
      canCompare: false,
      message: "Too little finished data in this period to compare with the previous period.",
      currentRate: null,
      previousRate: null,
      deltaPoints: null,
    };
  }

  const currentStats = summarizeRange(habits, finishedDates, completedSet);
  // Build equivalent previous period of the exact same length
  const prevStart =
    mode === "week"
      ? addDays(rangeStart, -7)
      : (() => {
          const [y, m] = rangeStart.split("-").map(Number);
          const dt = new Date(Date.UTC(y, m - 2, 1));
          const yy = String(dt.getUTCFullYear()).padStart(4, "0");
          const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
          return `${yy}-${mm}-01`;
        })();

  const prevDates: string[] = [];
  for (let i = 0; i < finishedDates.length; i++) {
    prevDates.push(addDays(prevStart, i));
  }
  const prevStats = summarizeRange(habits, prevDates, completedSet);

  if (currentStats.scheduled < 3 || prevStats.scheduled < 3) {
    return {
      canCompare: false,
      message: "Keep checking in over a few more scheduled days before comparing periods.",
      currentRate:
        currentStats.scheduled > 0
          ? Math.round((currentStats.completed / currentStats.scheduled) * 100)
          : null,
      previousRate:
        prevStats.scheduled > 0
          ? Math.round((prevStats.completed / prevStats.scheduled) * 100)
          : null,
      deltaPoints: null,
    };
  }

  const currentRate = Math.round((currentStats.completed / currentStats.scheduled) * 100);
  const previousRate = Math.round((prevStats.completed / prevStats.scheduled) * 100);
  const deltaPoints = currentRate - previousRate;

  const periodNoun = mode === "week" ? "week" : "month";
  let message: string;
  if (Math.abs(deltaPoints) <= 3) {
    message = `Steady compared with the equivalent days last ${periodNoun} (${currentRate}% vs. ${previousRate}%).`;
  } else if (deltaPoints > 0) {
    message = `Up ${deltaPoints} percentage points from the equivalent days last ${periodNoun} (${currentRate}% vs. ${previousRate}%).`;
  } else {
    message = `${Math.abs(deltaPoints)} percentage points lower than the equivalent days last ${periodNoun} (${currentRate}% vs. ${previousRate}%).`;
  }

  return {
    canCompare: true,
    message,
    currentRate,
    previousRate,
    deltaPoints,
  };
}

export function computeProgress(params: {
  mode: "week" | "month";
  anchorDate: string;
  userToday: string;
  weekStart: WeekStart;
  habits: HabitRecord[];
  checkins: HabitCheckinRecord[];
}): ProgressResponse {
  const { mode, anchorDate, userToday, weekStart, habits, checkins } = params;
  const completedSet = buildCompletedSet(checkins);

  const range =
    mode === "week"
      ? getWeekRange(anchorDate, weekStart)
      : getMonthRange(anchorDate);

  const periodDates = range.dates;
  const finishedDates = periodDates.filter((d) => d < userToday);
  const includesToday = periodDates.includes(userToday);

  let finishedScheduled = 0;
  let finishedCompleted = 0;
  let todayScheduled = 0;
  let todayCompleted = 0;
  let totalScheduledInPeriod = 0;

  const dailyChart: DailyChartPoint[] = periodDates.map((d) => {
    const isToday = d === userToday;
    const isFuture = d > userToday;
    const isFinished = d < userToday;

    let scheduledCount = 0;
    let completedCount = 0;

    if (!isFuture) {
      for (const h of habits) {
        if (isHabitScheduledOnDate(h, d)) {
          scheduledCount += 1;
          totalScheduledInPeriod += 1;
          if (completedSet.has(`${h.id}:${d}`)) {
            completedCount += 1;
          }
        }
      }
    }

    if (isFinished) {
      finishedScheduled += scheduledCount;
      finishedCompleted += completedCount;
    } else if (isToday) {
      todayScheduled += scheduledCount;
      todayCompleted += completedCount;
    }

    return {
      date: d,
      label: formatDateShort(d),
      shortLabel:
        mode === "week" ? formatWeekdayShort(getWeekday(d)) : String(Number(d.slice(8, 10))),
      isToday,
      isFuture,
      isFinished,
      scheduledCount,
      completedCount,
      rate:
        !isFuture && scheduledCount > 0
          ? Math.round((completedCount / scheduledCount) * 100)
          : null,
    };
  });

  const finishedRate =
    finishedScheduled > 0
      ? Math.round((finishedCompleted / finishedScheduled) * 100)
      : null;

  let headline: string;
  if (totalScheduledInPeriod === 0) {
    headline = "No scheduled habits";
  } else if (finishedScheduled === 0) {
    headline = "No finished occurrences yet";
  } else {
    headline = `${finishedCompleted} of ${finishedScheduled} finished occurrences (${finishedRate}%)`;
  }

  let subline: string;
  if (!includesToday) {
    subline =
      totalScheduledInPeriod === 0
        ? "Nothing was scheduled during these dates."
        : "All days in this range have finished.";
  } else if (todayScheduled === 0) {
    subline = "Nothing scheduled for today.";
  } else if (todayCompleted === todayScheduled) {
    subline = `Today: ${todayCompleted} of ${todayScheduled} complete`;
  } else {
    subline = `Today: ${todayCompleted} of ${todayScheduled} in progress`;
  }

  const comparison = computeComparison(
    mode,
    range.start,
    finishedDates,
    habits,
    completedSet
  );

  // Build calendar grid (padded to full weeks for Month view, exact 7 days for Week view)
  const calendarDates = (() => {
    if (mode === "week") return periodDates;
    const firstWeek = getWeekRange(range.start, weekStart);
    const lastWeek = getWeekRange(range.end, weekStart);
    return getDatesBetween(firstWeek.start, lastWeek.end);
  })();

  const calendarDays = calendarDates.map((d) => {
    const isInPeriod = d >= range.start && d <= range.end;
    const isToday = d === userToday;
    const isFuture = d > userToday;
    let scheduledCount = 0;
    let completedCount = 0;

    if (!isFuture) {
      for (const h of habits) {
        if (isHabitScheduledOnDate(h, d)) {
          scheduledCount += 1;
          if (completedSet.has(`${h.id}:${d}`)) {
            completedCount += 1;
          }
        }
      }
    }

    let statusSummary: ProgressResponse["calendarDays"][number]["statusSummary"];
    if (isFuture) {
      statusSummary = "future";
    } else if (scheduledCount === 0) {
      statusSummary = "not_scheduled";
    } else if (completedCount >= scheduledCount) {
      statusSummary = "all_done";
    } else if (isToday) {
      statusSummary = "in_progress";
    } else if (completedCount > 0) {
      statusSummary = "partial";
    } else {
      statusSummary = "scheduled_open";
    }

    return {
      date: d,
      dayOfMonth: Number(d.slice(8, 10)),
      weekday: getWeekday(d),
      isInPeriod,
      isToday,
      isFuture,
      scheduledCount,
      completedCount,
      statusSummary,
    };
  });

  // Per-habit breakdown (only include habits that existed on or before range.end and had any relevance, or all active/paused)
  const habitBreakdowns: HabitBreakdownItem[] = habits
    .filter((h) => h.createdDate <= range.end)
    .map((h) => {
      let hFinishedScheduled = 0;
      let hFinishedCompleted = 0;
      let hTodayScheduled = false;
      let hTodayCompleted = false;

      const days = periodDates.map((d) => {
        const status = getDayCellStatus(h, d, userToday, completedSet);
        if (d < userToday && (status === "completed" || status === "scheduled_incomplete")) {
          hFinishedScheduled += 1;
          if (status === "completed") hFinishedCompleted += 1;
        }
        if (d === userToday && (status === "completed" || status === "in_progress_today")) {
          hTodayScheduled = true;
          hTodayCompleted = status === "completed";
        }
        return { date: d, status };
      });

      const currentSeg = getScheduleForDate(h, range.end < userToday ? range.end : userToday);
      const scheduleSummary = currentSeg
        ? formatWeekdaysList(currentSeg.weekdays, currentSeg.scheduleType)
        : "Every day";

      return {
        habitId: h.id,
        name: h.name,
        goal: h.goal,
        status: h.status,
        scheduleSummary,
        finishedScheduled: hFinishedScheduled,
        finishedCompleted: hFinishedCompleted,
        finishedRate:
          hFinishedScheduled > 0
            ? Math.round((hFinishedCompleted / hFinishedScheduled) * 100)
            : null,
        todayScheduled: hTodayScheduled,
        todayCompleted: hTodayCompleted,
        currentStreak: computeHabitStreak(h, userToday, completedSet),
        days,
      };
    });

  // Plain-language chart summary
  const activeFinishedDays = dailyChart.filter((p) => p.isFinished && p.scheduledCount > 0);
  let chartSummary: string;
  if (totalScheduledInPeriod === 0) {
    chartSummary = "No scheduled habits in this period.";
  } else if (activeFinishedDays.length === 0) {
    chartSummary = includesToday
      ? `Today has ${todayScheduled} scheduled habit${todayScheduled === 1 ? "" : "s"} in progress.`
      : "No finished scheduled days in this period.";
  } else {
    const best = activeFinishedDays.reduce((a, b) =>
      (b.rate ?? 0) > (a.rate ?? 0) ? b : a
    );
    chartSummary = `Across ${activeFinishedDays.length} finished day${
      activeFinishedDays.length === 1 ? "" : "s"
    }, you completed ${finishedCompleted} of ${finishedScheduled} scheduled habits (${finishedRate}%). Highest day: ${
      best.label
    } (${best.completedCount} of ${best.scheduledCount}).`;
  }

  return {
    mode,
    anchorDate,
    rangeStart: range.start,
    rangeEnd: range.end,
    userToday,
    weekStart,
    hasAnyHabits: habits.length > 0,
    summary: {
      finishedScheduled,
      finishedCompleted,
      finishedRate,
      todayScheduled,
      todayCompleted,
      includesToday,
      totalScheduledInPeriod,
      headline,
      subline,
    },
    comparison,
    dailyChart,
    chartSummary,
    calendarDays,
    habitBreakdowns,
  };
}

export function computeGentleInsight(params: {
  habits: HabitRecord[];
  checkins: HabitCheckinRecord[];
  userToday: string;
}): GentleInsight | null {
  const { habits, checkins, userToday } = params;
  const completedSet = buildCompletedSet(checkins);
  const windowDates = getDatesBetween(addDays(userToday, -7), addDays(userToday, -1));

  for (const h of habits) {
    if (h.status !== "active") continue;
    if (h.dismissedInsightUntil && h.dismissedInsightUntil > userToday) continue;

    let scheduledCount = 0;
    let completedCount = 0;
    for (const d of windowDates) {
      if (isHabitScheduledOnDate(h, d)) {
        scheduledCount += 1;
        if (completedSet.has(`${h.id}:${d}`)) {
          completedCount += 1;
        }
      }
    }

    if (scheduledCount >= 3 && completedCount <= 1) {
      const countPhrase =
        completedCount === 0
          ? "0 times"
          : completedCount === 1
          ? "once"
          : `${completedCount} times`;
      return {
        habitId: h.id,
        habitName: h.name,
        completedCount,
        scheduledCount,
        message: `"${h.name}" was checked off ${countPhrase} this week. Keep it as is, try fewer days, or make it smaller?`,
      };
    }
  }

  return null;
}
