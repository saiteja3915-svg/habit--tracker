import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { HabitRecord, ScheduleType } from "../../shared/types.js";
import { getScheduleForDate } from "../../shared/progress.js";
import { api, ApiError } from "../lib/api.js";

const WEEKDAY_CHOICES = [
  { num: 1, short: "Mon", full: "Monday" },
  { num: 2, short: "Tue", full: "Tuesday" },
  { num: 3, short: "Wed", full: "Wednesday" },
  { num: 4, short: "Thu", full: "Thursday" },
  { num: 5, short: "Fri", full: "Friday" },
  { num: 6, short: "Sat", full: "Saturday" },
  { num: 0, short: "Sun", full: "Sunday" },
];

export const HABIT_EXAMPLES = [
  { name: "Walk for 10 minutes", goal: "Step outside after lunch" },
  { name: "Drink a glass of water", goal: "Right after waking up" },
  { name: "Read 5 pages", goal: "Before bed" },
  { name: "Stretch for 5 minutes", goal: "Loosen shoulders and back" },
];

interface HabitModalProps {
  open: boolean;
  editingHabit?: HabitRecord | null;
  prefill?: { name: string; goal?: string } | null;
  userToday: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function HabitModal({
  open,
  editingHabit,
  prefill,
  userToday,
  onClose,
  onSaved,
}: HabitModalProps) {
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [scheduleType, setScheduleType] = useState<ScheduleType>("daily");
  const [weekdays, setWeekdays] = useState<number[]>([1, 3, 5]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingHabit) {
      setName(editingHabit.name);
      setGoal(editingHabit.goal ?? "");
      const seg = getScheduleForDate(editingHabit, userToday);
      if (seg) {
        setScheduleType(seg.scheduleType);
        setWeekdays(seg.scheduleType === "weekdays" ? seg.weekdays : [1, 3, 5]);
      } else {
        setScheduleType("daily");
        setWeekdays([1, 3, 5]);
      }
    } else if (prefill) {
      setName(prefill.name);
      setGoal(prefill.goal ?? "");
      setScheduleType("daily");
      setWeekdays([1, 3, 5]);
    } else {
      setName("");
      setGoal("");
      setScheduleType("daily");
      setWeekdays([1, 3, 5]);
    }
    window.setTimeout(() => nameInputRef.current?.focus(), 20);
  }, [open, editingHabit, prefill, userToday]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  function toggleWeekday(dayNum: number) {
    setWeekdays((prev) =>
      prev.includes(dayNum)
        ? prev.filter((d) => d !== dayNum)
        : [...prev, dayNum].sort((a, b) => a - b)
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Please enter a habit name.");
      return;
    }
    if (scheduleType === "weekdays" && weekdays.length === 0) {
      setError("Select at least one day of the week.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      if (editingHabit) {
        await api.updateHabit(editingHabit.id, {
          name: trimmedName,
          goal: goal.trim() || null,
          scheduleType,
          weekdays: scheduleType === "weekdays" ? weekdays : undefined,
        });
      } else {
        await api.createHabit({
          name: trimmedName,
          goal: goal.trim() || null,
          scheduleType,
          weekdays: scheduleType === "weekdays" ? weekdays : undefined,
        });
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not save habit. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel stack"
        role="dialog"
        aria-modal="true"
        aria-labelledby="habit-modal-title"
      >
        <div className="row-between">
          <h2 id="habit-modal-title" className="section-title">
            {editingHabit ? "Edit habit" : "Add a habit"}
          </h2>
          <button
            type="button"
            className="btn btn-subtle btn-icon"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {!editingHabit && !prefill && (
          <div className="stack-sm">
            <span className="small">Ideas (tap to prefill):</span>
            <div className="chip-list">
              {HABIT_EXAMPLES.map((ex) => (
                <button
                  key={ex.name}
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    setName(ex.name);
                    setGoal(ex.goal);
                  }}
                >
                  {ex.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="notice notice-warn">
            {error}
          </div>
        )}

        <form className="stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="habit-name-input">Habit name</label>
            <input
              ref={nameInputRef}
              id="habit-name-input"
              type="text"
              required
              maxLength={100}
              className="input"
              placeholder="e.g., Walk for 10 minutes"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="habit-goal-input">Personal goal (optional)</label>
            <input
              id="habit-goal-input"
              type="text"
              maxLength={200}
              className="input"
              placeholder="e.g., Just step outside around the block"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
          </div>

          <fieldset className="field" style={{ border: "none", padding: 0, margin: 0 }}>
            <legend style={{ fontWeight: 600, fontSize: "0.92rem", marginBottom: 6 }}>
              Schedule
            </legend>
            <div className="segmented" role="group" aria-label="Schedule frequency">
              <button
                type="button"
                aria-pressed={scheduleType === "daily"}
                onClick={() => setScheduleType("daily")}
              >
                Every day
              </button>
              <button
                type="button"
                aria-pressed={scheduleType === "weekdays"}
                onClick={() => setScheduleType("weekdays")}
              >
                Selected days
              </button>
            </div>

            {scheduleType === "weekdays" && (
              <div
                className="weekday-grid"
                style={{ marginTop: 10 }}
                role="group"
                aria-label="Choose days of the week"
              >
                {WEEKDAY_CHOICES.map((d) => (
                  <button
                    key={d.num}
                    type="button"
                    className="weekday-btn"
                    aria-label={d.full}
                    aria-pressed={weekdays.includes(d.num)}
                    onClick={() => toggleWeekday(d.num)}
                  >
                    {d.short}
                  </button>
                ))}
              </div>
            )}

            {editingHabit && (
              <span className="small" style={{ marginTop: 6 }}>
                Changes apply going forward from today. Past check-ins stay untouched.
              </span>
            )}
          </fieldset>

          <div className="row-between" style={{ marginTop: 4 }}>
            <button type="button" className="btn btn-subtle" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy
                ? "Saving..."
                : editingHabit
                ? "Save changes"
                : "Add habit"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
