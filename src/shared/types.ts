export type HabitStatus = "active" | "paused" | "archived";
export type ScheduleType = "daily" | "weekdays";
export type WeekStart = "monday" | "sunday";
export type InactiveKind = "paused" | "archived";

export interface UserSettings {
  userId: string;
  timezone: string;
  weekStart: WeekStart;
  remindersEnabled: boolean;
  reminderTime: string; // HH:MM
  reminderShowDetails: boolean;
}

export interface HabitScheduleSegment {
  id: string;
  habitId: string;
  scheduleType: ScheduleType;
  weekdays: number[]; // 0=Sun..6=Sat
  effectiveFrom: string; // YYYY-MM-DD
  createdAt: string;
}

export interface HabitInactivePeriod {
  id: string;
  habitId: string;
  kind: InactiveKind;
  startDate: string; // YYYY-MM-DD (inclusive)
  endDate: string | null; // YYYY-MM-DD (exclusive), null if currently ongoing
  createdAt: string;
}

export interface HabitRecord {
  id: string;
  userId: string;
  name: string;
  goal: string | null;
  status: HabitStatus;
  createdDate: string; // YYYY-MM-DD in user's timezone at creation
  dismissedInsightUntil: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  schedules: HabitScheduleSegment[];
  inactivePeriods: HabitInactivePeriod[];
}

export interface HabitCheckinRecord {
  id: string;
  habitId: string;
  userId: string;
  date: string; // YYYY-MM-DD
  completed: boolean;
  updatedAt: string;
}

export interface DailyNoteRecord {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  content: string;
  updatedAt: string;
}

export interface TodayHabitItem {
  habit: HabitRecord;
  scheduledOnDate: boolean;
  completed: boolean;
  inactiveKindOnDate: InactiveKind | null;
}

export interface GentleInsight {
  habitId: string;
  habitName: string;
  completedCount: number;
  scheduledCount: number;
  message: string;
}

export interface TodayResponse {
  date: string;
  userToday: string;
  isToday: boolean;
  hasAnyHabits: boolean;
  scheduledCount: number;
  completedCount: number;
  items: TodayHabitItem[];
  pausedHabits: HabitRecord[];
  archivedHabits: HabitRecord[];
  note: {
    date: string;
    content: string;
    updatedAt: string | null;
  };
  insight: GentleInsight | null;
}

export type DayCellStatus =
  | "completed"
  | "scheduled_incomplete"
  | "in_progress_today"
  | "not_scheduled"
  | "paused"
  | "archived"
  | "before_start"
  | "future";

export interface DailyChartPoint {
  date: string;
  label: string;
  shortLabel: string;
  isToday: boolean;
  isFuture: boolean;
  isFinished: boolean;
  scheduledCount: number;
  completedCount: number;
  rate: number | null; // 0..100 or null if nothing scheduled
}

export interface HabitBreakdownItem {
  habitId: string;
  name: string;
  goal: string | null;
  status: HabitStatus;
  scheduleSummary: string;
  finishedScheduled: number;
  finishedCompleted: number;
  finishedRate: number | null;
  todayScheduled: boolean;
  todayCompleted: boolean;
  currentStreak: number;
  days: Array<{
    date: string;
    status: DayCellStatus;
  }>;
}

export interface PeriodComparison {
  canCompare: boolean;
  message: string;
  currentRate: number | null;
  previousRate: number | null;
  deltaPoints: number | null;
}

export interface ProgressResponse {
  mode: "week" | "month";
  anchorDate: string;
  rangeStart: string;
  rangeEnd: string;
  userToday: string;
  weekStart: WeekStart;
  hasAnyHabits: boolean;
  summary: {
    finishedScheduled: number;
    finishedCompleted: number;
    finishedRate: number | null;
    todayScheduled: number;
    todayCompleted: number;
    includesToday: boolean;
    totalScheduledInPeriod: number;
    headline: string;
    subline: string;
  };
  comparison: PeriodComparison;
  dailyChart: DailyChartPoint[];
  chartSummary: string;
  calendarDays: Array<{
    date: string;
    dayOfMonth: number;
    weekday: number;
    isInPeriod: boolean;
    isToday: boolean;
    isFuture: boolean;
    scheduledCount: number;
    completedCount: number;
    statusSummary:
      | "all_done"
      | "partial"
      | "scheduled_open"
      | "in_progress"
      | "not_scheduled"
      | "future";
  }>;
  habitBreakdowns: HabitBreakdownItem[];
}
