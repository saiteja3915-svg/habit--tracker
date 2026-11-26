import type {
  HabitRecord,
  ProgressResponse,
  ScheduleType,
  TodayResponse,
  UserSettings,
} from "../../shared/types.js";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let msg = "Request failed. Please try again.";
    try {
      const data = await res.json();
      if (typeof data?.error === "string") msg = data.error;
      else if (typeof data?.message === "string") msg = data.message;
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(msg, res.status);
  }

  return (await res.json()) as T;
}

export const api = {
  getToday(date?: string): Promise<TodayResponse> {
    const qs = date ? `?date=${encodeURIComponent(date)}` : "";
    return requestJson<TodayResponse>(`/api/today${qs}`);
  },

  createHabit(input: {
    name: string;
    goal?: string | null;
    scheduleType?: ScheduleType;
    weekdays?: number[];
  }): Promise<{ habit: HabitRecord }> {
    return requestJson<{ habit: HabitRecord }>("/api/habits", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  updateHabit(
    id: string,
    input: {
      name?: string;
      goal?: string | null;
      scheduleType?: ScheduleType;
      weekdays?: number[];
    }
  ): Promise<{ habit: HabitRecord }> {
    return requestJson<{ habit: HabitRecord }>(`/api/habits/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  habitAction(
    id: string,
    action: "pause" | "resume" | "archive" | "restore"
  ): Promise<{ habit: HabitRecord }> {
    return requestJson<{ habit: HabitRecord }>(
      `/api/habits/${encodeURIComponent(id)}/${action}`,
      { method: "POST" }
    );
  },

  dismissInsight(id: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(
      `/api/habits/${encodeURIComponent(id)}/dismiss-insight`,
      { method: "POST" }
    );
  },

  deleteHabitPermanently(id: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(`/api/habits/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  setCheckin(input: {
    habitId: string;
    date: string;
    completed: boolean;
  }): Promise<{ checkin: { id: string; completed: boolean } }> {
    return requestJson("/api/checkins", {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  saveNote(date: string, content: string): Promise<{ note: { date: string; content: string; updatedAt: string } }> {
    return requestJson(`/api/notes/${encodeURIComponent(date)}`, {
      method: "PUT",
      body: JSON.stringify({ content }),
    });
  },

  getProgress(mode: "week" | "month", date?: string): Promise<ProgressResponse> {
    const params = new URLSearchParams({ mode });
    if (date) params.set("date", date);
    return requestJson<ProgressResponse>(`/api/progress?${params.toString()}`);
  },

  getSettings(): Promise<{
    user: { id: string; email: string; name: string };
    settings: UserSettings;
  }> {
    return requestJson("/api/settings");
  },

  updateSettings(
    patch: Partial<Omit<UserSettings, "userId">>
  ): Promise<{ settings: UserSettings }> {
    return requestJson("/api/settings", {
      method: "PUT",
      body: JSON.stringify(patch),
    });
  },

  deleteAccount(input: { password: string; confirmation: "DELETE" }): Promise<{ ok: boolean }> {
    return requestJson("/api/account/delete", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
};
