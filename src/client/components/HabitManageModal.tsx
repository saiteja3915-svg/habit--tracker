import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Archive, Pause, Play, RotateCcw, Trash2, X } from "lucide-react";
import type { HabitRecord } from "../../shared/types.js";
import { api, ApiError } from "../lib/api.js";

interface HabitManageModalProps {
  habit: HabitRecord | null;
  onClose: () => void;
  onEdit: (habit: HabitRecord) => void;
  onChanged: () => Promise<void>;
}

export function HabitManageModal({
  habit,
  onClose,
  onEdit,
  onChanged,
}: HabitManageModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmDelete(false);
    setError(null);
  }, [habit]);

  useEffect(() => {
    if (!habit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [habit, onClose]);

  if (!habit) return null;

  async function runAction(action: "pause" | "resume" | "archive" | "restore") {
    if (!habit) return;
    setBusy(true);
    setError(null);
    try {
      await api.habitAction(habit.id, action);
      await onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update habit.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePermanentDelete() {
    if (!habit) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteHabitPermanently(habit.id);
      await onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete habit.");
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
        aria-labelledby="manage-habit-title"
      >
        <div className="row-between">
          <div>
            <h2 id="manage-habit-title" className="section-title">
              {habit.name}
            </h2>
            {habit.goal && (
              <p className="small" style={{ margin: "2px 0 0" }}>
                {habit.goal}
              </p>
            )}
          </div>
          <button
            type="button"
            className="btn btn-subtle btn-icon"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div role="alert" className="notice notice-warn">
            {error}
          </div>
        )}

        <div className="stack-sm">
          <button
            type="button"
            className="btn"
            onClick={() => {
              const target = habit;
              onClose();
              onEdit(target);
            }}
          >
            Edit name, goal, or schedule
          </button>

          {habit.status === "active" && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => runAction("pause")}
            >
              <Pause size={16} aria-hidden="true" />
              Pause habit (take a break without breaking your history)
            </button>
          )}

          {habit.status === "paused" && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => runAction("resume")}
            >
              <Play size={16} aria-hidden="true" />
              Resume habit
            </button>
          )}

          {habit.status !== "archived" ? (
            <div className="notice stack-sm">
              <div>
                <strong>Archive (recommended, reversible)</strong>
                <p className="small" style={{ margin: "4px 0 0" }}>
                  Removes this habit from Today while preserving all past check-ins and progress charts. You can restore it anytime.
                </p>
              </div>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => runAction("archive")}
              >
                <Archive size={16} aria-hidden="true" />
                Archive habit
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => runAction("restore")}
            >
              <RotateCcw size={16} aria-hidden="true" />
              Restore habit
            </button>
          )}
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--border-subtle)", width: "100%" }} />

        {!confirmDelete ? (
          <button
            type="button"
            className="btn btn-danger-outline"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 size={16} aria-hidden="true" />
            Permanently delete habit
          </button>
        ) : (
          <div className="notice notice-danger stack-sm" role="alert">
            <div>
              <strong>Permanent deletion cannot be undone</strong>
              <p className="small" style={{ margin: "4px 0 0", color: "inherit" }}>
                This removes &ldquo;{habit.name}&rdquo; along with all of its past check-in records and schedule history from your account and future exports. If you want to keep your history, archive it instead.
              </p>
            </div>
            <div className="row-between">
              <button
                type="button"
                className="btn btn-subtle"
                onClick={() => setConfirmDelete(false)}
              >
                Keep habit
              </button>
              <button
                type="button"
                className="btn btn-danger-outline"
                disabled={busy}
                onClick={handlePermanentDelete}
              >
                {busy ? "Deleting..." : "Confirm permanent delete"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
