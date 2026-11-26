import type { UserSettings } from "../../shared/types.js";

export function canUseNotifications(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (!canUseNotifications()) return "unsupported";
  if (Notification.permission === "granted") return "granted";
  return Notification.requestPermission();
}

/**
 * Schedules a gentle local browser reminder when the tab is open.
 * Hides habit names and notes by default unless reminderShowDetails is true.
 */
export function scheduleLocalReminder(
  settings: UserSettings,
  pendingHabitNames: string[]
): () => void {
  if (
    !settings.remindersEnabled ||
    !canUseNotifications() ||
    Notification.permission !== "granted"
  ) {
    return () => {};
  }

  let firedDate = "";
  const timer = window.setInterval(() => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const todayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
    if (`${hh}:${mm}` === settings.reminderTime && firedDate !== todayKey) {
      firedDate = todayKey;
      const body =
        settings.reminderShowDetails && pendingHabitNames.length > 0
          ? `Open habits: ${pendingHabitNames.slice(0, 3).join(", ")}`
          : "Time for your gentle daily check-in.";
      new Notification("Quiet Steps", { body });
    }
  }, 30_000);

  return () => window.clearInterval(timer);
}
