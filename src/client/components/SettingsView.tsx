import React, { useMemo, useState } from "react";
import { Download, LogOut, Trash2 } from "lucide-react";
import type { UserSettings, WeekStart } from "../../shared/types.js";
import { api, ApiError } from "../lib/api.js";
import {
  canUseNotifications,
  requestNotificationPermission,
} from "../lib/notifications.js";

const FALLBACK_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Kolkata",
  "Asia/Tokyo",
  "Australia/Sydney",
];

interface SettingsViewProps {
  user: { id: string; email: string; name: string };
  settings: UserSettings;
  onSettingsUpdated: (next: UserSettings) => void;
  onSignOut: () => Promise<void>;
  onAccountDeleted: () => void;
}

export function SettingsView({
  user,
  settings,
  onSettingsUpdated,
  onSignOut,
  onAccountDeleted,
}: SettingsViewProps) {
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Account deletion state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const timezones = useMemo(() => {
    try {
      const intl = Intl as unknown as {
        supportedValuesOf?: (key: string) => string[];
      };
      if (typeof intl.supportedValuesOf === "function") {
        const vals = intl.supportedValuesOf("timeZone");
        if (vals.includes("UTC")) return vals;
        return ["UTC", ...vals];
      }
    } catch {
      // ignore
    }
    return FALLBACK_TIMEZONES;
  }, []);

  async function savePatch(patch: Partial<Omit<UserSettings, "userId">>) {
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await api.updateSettings(patch);
      onSettingsUpdated(res.settings);
      setStatusMsg("Settings saved.");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Could not save settings."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleReminders(enabled: boolean) {
    if (enabled && canUseNotifications()) {
      const perm = await requestNotificationPermission();
      if (perm === "denied") {
        setErrorMsg(
          "Browser notifications are blocked for this site. You can enable them in browser settings, or keep reminders off."
        );
        return;
      }
    }
    await savePatch({ remindersEnabled: enabled });
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    if (deleteConfirm.trim() !== "DELETE") {
      setDeleteError('Please type DELETE to confirm permanent account removal.');
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.deleteAccount({
        password: deletePassword,
        confirmation: "DELETE",
      });
      onAccountDeleted();
    } catch (err) {
      setDeleteError(
        err instanceof ApiError
          ? err.message
          : "Could not delete account. Please verify your password."
      );
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="stack narrow-container">
      <section className="card stack-sm" aria-label="Preferences">
        <h1 className="display-title" style={{ fontSize: "1.6rem" }}>
          Settings
        </h1>

        {statusMsg && (
          <div role="status" className="notice notice-success">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div role="alert" className="notice notice-warn">
            {errorMsg}
          </div>
        )}

        <div className="field">
          <label htmlFor="settings-timezone">Timezone</label>
          <select
            id="settings-timezone"
            className="select"
            value={settings.timezone}
            disabled={saving}
            onChange={(e) => void savePatch({ timezone: e.target.value })}
          >
            {!timezones.includes(settings.timezone) && (
              <option value={settings.timezone}>{settings.timezone}</option>
            )}
            {timezones.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
          <span className="small">
            Determines when today ends for check-ins and streaks.
          </span>
        </div>

        <fieldset className="field" style={{ border: "none", padding: 0, margin: 0 }}>
          <legend style={{ fontWeight: 600, fontSize: "0.92rem", marginBottom: 6 }}>
            Week starts on
          </legend>
          <div className="segmented" role="group" aria-label="Week start day">
            {(["monday", "sunday"] as WeekStart[]).map((ws) => (
              <button
                key={ws}
                type="button"
                disabled={saving}
                aria-pressed={settings.weekStart === ws}
                onClick={() => void savePatch({ weekStart: ws })}
              >
                {ws === "monday" ? "Monday" : "Sunday"}
              </button>
            ))}
          </div>
        </fieldset>
      </section>

      {/* Opt-in Reminders */}
      <section className="card stack-sm" aria-label="Reminders">
        <h2 className="section-title">Gentle reminders (optional)</h2>
        <p className="muted" style={{ margin: 0 }}>
          Off by default. When enabled, browser reminders appear only while this app is open.
        </p>

        <label className="toggle-row">
          <span>Enable daily check-in reminder</span>
          <span className="toggle-switch">
            <input
              type="checkbox"
              checked={settings.remindersEnabled}
              disabled={saving}
              onChange={(e) => void handleToggleReminders(e.target.checked)}
            />
            <span className="toggle-track" aria-hidden="true">
              <span className="toggle-knob" />
            </span>
          </span>
        </label>

        {settings.remindersEnabled && (
          <div className="stack-sm" style={{ paddingLeft: 4 }}>
            <div className="field" style={{ maxWidth: 180 }}>
              <label htmlFor="reminder-time">Reminder time</label>
              <input
                id="reminder-time"
                type="time"
                className="input"
                value={settings.reminderTime}
                disabled={saving}
                onChange={(e) =>
                  void savePatch({ reminderTime: e.target.value })
                }
              />
            </div>

            <label className="toggle-row">
              <span>
                Show habit names in notification previews (hidden by default for privacy; notes are never shown)
              </span>
              <span className="toggle-switch">
                <input
                  type="checkbox"
                  checked={settings.reminderShowDetails}
                  disabled={saving}
                  onChange={(e) =>
                    void savePatch({ reminderShowDetails: e.target.checked })
                  }
                />
                <span className="toggle-track" aria-hidden="true">
                  <span className="toggle-knob" />
                </span>
              </span>
            </label>
          </div>
        )}
      </section>

      {/* Export Data */}
      <section className="card stack-sm" aria-label="Export your data">
        <h2 className="section-title">Export your data</h2>
        <p className="muted" style={{ margin: 0 }}>
          Download a readable copy of your habits, schedules, check-ins, and reflections anytime.
        </p>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <a
            href="/api/export?format=json"
            download="habit-tracker-export.json"
            className="btn"
          >
            <Download size={16} aria-hidden="true" />
            Export JSON
          </a>
          <a
            href="/api/export?format=csv"
            download="habit-tracker-export.csv"
            className="btn"
          >
            <Download size={16} aria-hidden="true" />
            Export CSV
          </a>
        </div>
      </section>

      {/* Account & Deletion */}
      <section className="card stack-sm" aria-label="Account">
        <h2 className="section-title">Account</h2>
        <p className="muted" style={{ margin: 0 }}>
          Signed in as <strong>{user.email}</strong>
        </p>

        <div className="row" style={{ flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn"
            onClick={() => void onSignOut()}
          >
            <LogOut size={16} aria-hidden="true" />
            Sign out
          </button>

          {!deleteOpen && (
            <button
              type="button"
              className="btn btn-danger-outline"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 size={16} aria-hidden="true" />
              Delete account
            </button>
          )}
        </div>

        {deleteOpen && (
          <form
            className="notice notice-danger stack-sm"
            onSubmit={handleDeleteAccount}
            style={{ marginTop: 8 }}
          >
            <strong>Permanently delete your account</strong>
            <p className="small" style={{ margin: 0, color: "inherit" }}>
              This permanently removes your account, all habits, check-ins, and private notes. Consider exporting your data first. To proceed, confirm your password and type DELETE.
            </p>

            {deleteError && (
              <div role="alert" style={{ fontWeight: 600 }}>
                {deleteError}
              </div>
            )}

            <div className="field">
              <label htmlFor="delete-password">Current password</label>
              <input
                id="delete-password"
                type="password"
                required
                autoComplete="current-password"
                className="input"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="delete-confirm">Type DELETE to confirm</label>
              <input
                id="delete-confirm"
                type="text"
                required
                className="input"
                placeholder="DELETE"
                value={deleteConfirm}
                onChange={(e) => setDeleteConfirm(e.target.value)}
              />
            </div>

            <div className="row-between">
              <button
                type="button"
                className="btn btn-subtle"
                onClick={() => {
                  setDeleteOpen(false);
                  setDeletePassword("");
                  setDeleteConfirm("");
                  setDeleteError(null);
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-danger-outline"
                disabled={deleteBusy}
              >
                {deleteBusy ? "Deleting..." : "Permanently delete account"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
