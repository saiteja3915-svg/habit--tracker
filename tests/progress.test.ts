import { describe, expect, it } from "vitest";
import { computeGentleInsight, computeProgress } from "../src/shared/progress.js";
import type { HabitCheckinRecord, HabitRecord } from "../src/shared/types.js";

function makeHabit(overrides: Partial<HabitRecord> = {}): HabitRecord {
  return {
    id: "h1",
    userId: "u1",
    name: "Walk for 10 minutes",
    goal: "Walk around the block",
    status: "active",
    createdDate: "2026-11-23", // Monday
    dismissedInsightUntil: null,
    createdAt: "2026-11-23T08:00:00Z",
    updatedAt: "2026-11-23T08:00:00Z",
    archivedAt: null,
    schedules: [
      {
        id: "s1",
        habitId: "h1",
        scheduleType: "weekdays",
        weekdays: [1, 3, 5], // Mon, Wed, Fri
        effectiveFrom: "2026-11-23",
        createdAt: "2026-11-23T08:00:00Z",
      },
    ],
    inactivePeriods: [],
    ...overrides,
  };
}

function makeCheckin(habitId: string, date: string, completed = true): HabitCheckinRecord {
  return {
    id: `${habitId}-${date}`,
    habitId,
    userId: "u1",
    date,
    completed,
    updatedAt: `${date}T12:00:00Z`,
  };
}

describe("Progress calculation rules", () => {
  it("handles MWF habit completed Mon & Wed evaluated on Friday morning", () => {
    const habit = makeHabit();
    const checkins = [
      makeCheckin("h1", "2026-11-23", true), // Monday
      makeCheckin("h1", "2026-11-25", true), // Wednesday
    ];

    const progress = computeProgress({
      mode: "week",
      anchorDate: "2026-11-27", // Friday
      userToday: "2026-11-27", // Friday morning
      weekStart: "monday",
      habits: [habit],
      checkins,
    });

    // Finished occurrences: Monday & Wednesday only (2 of 2 = 100%)
    expect(progress.summary.finishedScheduled).toBe(2);
    expect(progress.summary.finishedCompleted).toBe(2);
    expect(progress.summary.finishedRate).toBe(100);
    expect(progress.summary.headline).toContain("2 of 2 finished occurrences");

    // Friday is still in progress separately
    expect(progress.summary.todayScheduled).toBe(1);
    expect(progress.summary.todayCompleted).toBe(0);
    expect(progress.summary.subline).toContain("in progress");

    const breakdown = progress.habitBreakdowns[0];
    expect(breakdown.currentStreak).toBe(2);

    // Tuesday (24) and Thursday (26) are "not_scheduled", NOT "scheduled_incomplete"
    const dayMap = new Map(breakdown.days.map((d) => [d.date, d.status]));
    expect(dayMap.get("2026-11-23")).toBe("completed");
    expect(dayMap.get("2026-11-24")).toBe("not_scheduled");
    expect(dayMap.get("2026-11-25")).toBe("completed");
    expect(dayMap.get("2026-11-26")).toBe("not_scheduled");
    expect(dayMap.get("2026-11-27")).toBe("in_progress_today");
    expect(dayMap.get("2026-11-28")).toBe("future");
    expect(dayMap.get("2026-11-29")).toBe("future");
  });

  it("keeps MWF habit streak intact over the weekend", () => {
    const habit = makeHabit({ createdDate: "2026-11-16" });
    const checkins = [
      makeCheckin("h1", "2026-11-16", true), // Mon
      makeCheckin("h1", "2026-11-18", true), // Wed
      makeCheckin("h1", "2026-11-20", true), // Fri
    ];

    const progress = computeProgress({
      mode: "week",
      anchorDate: "2026-11-23", // Next Monday morning
      userToday: "2026-11-23",
      weekStart: "monday",
      habits: [habit],
      checkins,
    });

    expect(progress.habitBreakdowns[0].currentStreak).toBe(3);
  });

  it("shows 'No scheduled habits' instead of 0% for an empty week", () => {
    const habit = makeHabit({ createdDate: "2026-11-23" });
    const progress = computeProgress({
      mode: "week",
      anchorDate: "2026-11-09", // Prior week before habit started
      userToday: "2026-11-27",
      weekStart: "monday",
      habits: [habit],
      checkins: [],
    });

    expect(progress.summary.totalScheduledInPeriod).toBe(0);
    expect(progress.summary.finishedRate).toBeNull();
    expect(progress.summary.headline).toBe("No scheduled habits");
    expect(progress.summary.headline).not.toContain("0%");
  });

  it("excludes paused periods and preserves history when schedule changes going forward", () => {
    const habit = makeHabit({
      createdDate: "2026-11-16", // Mon Nov 16
      schedules: [
        {
          id: "s1",
          habitId: "h1",
          scheduleType: "daily",
          weekdays: [0, 1, 2, 3, 4, 5, 6],
          effectiveFrom: "2026-11-16",
          createdAt: "2026-11-16T08:00:00Z",
        },
        {
          id: "s2",
          habitId: "h1",
          scheduleType: "weekdays",
          weekdays: [1, 3, 5],
          effectiveFrom: "2026-11-20", // Changed to MWF on Friday Nov 20
          createdAt: "2026-11-20T08:00:00Z",
        },
      ],
      inactivePeriods: [
        {
          id: "p1",
          habitId: "h1",
          kind: "paused",
          startDate: "2026-11-18",
          endDate: "2026-11-20", // Paused Wed Nov 18 and Thu Nov 19
          createdAt: "2026-11-18T08:00:00Z",
        },
      ],
    });

    const checkins = [
      makeCheckin("h1", "2026-11-16", true), // Mon (daily) -> eligible
      makeCheckin("h1", "2026-11-17", true), // Tue (daily) -> eligible
      makeCheckin("h1", "2026-11-20", true), // Fri (MWF) -> eligible
    ];

    const progress = computeProgress({
      mode: "week",
      anchorDate: "2026-11-16",
      userToday: "2026-11-23",
      weekStart: "monday",
      habits: [habit],
      checkins,
    });

    // Eligible days in Nov 16..22:
    // Mon 16 (daily, done), Tue 17 (daily, done), Wed 18 (paused), Thu 19 (paused),
    // Fri 20 (MWF, done), Sat 21 (MWF not scheduled), Sun 22 (MWF not scheduled)
    expect(progress.summary.finishedScheduled).toBe(3);
    expect(progress.summary.finishedCompleted).toBe(3);
    expect(progress.summary.finishedRate).toBe(100);
  });

  it("avoids trend claims when there is too little data", () => {
    const habit = makeHabit({ createdDate: "2026-11-23" });
    const progress = computeProgress({
      mode: "week",
      anchorDate: "2026-11-27",
      userToday: "2026-11-27",
      weekStart: "monday",
      habits: [habit],
      checkins: [makeCheckin("h1", "2026-11-23", true)],
    });

    expect(progress.comparison.canCompare).toBe(false);
    expect(progress.comparison.message.toLowerCase()).toContain("more");
  });

  it("produces supportive insight without auto-changing goals", () => {
    const habit = makeHabit({
      createdDate: "2026-11-16",
      schedules: [
        {
          id: "s1",
          habitId: "h1",
          scheduleType: "daily",
          weekdays: [0, 1, 2, 3, 4, 5, 6],
          effectiveFrom: "2026-11-16",
          createdAt: "2026-11-16T08:00:00Z",
        },
      ],
    });
    const insight = computeGentleInsight({
      habits: [habit],
      checkins: [makeCheckin("h1", "2026-11-22", true)],
      userToday: "2026-11-27",
    });

    expect(insight).not.toBeNull();
    expect(insight?.message).toContain("checked off once this week");
    expect(insight?.message).toContain("Keep it as is, try fewer days, or make it smaller?");
  });
});
