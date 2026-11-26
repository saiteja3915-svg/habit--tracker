import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Feather,
  MoreHorizontal,
  Plus,
  RefreshCw,
} from "lucide-react";
import { addDays, formatDateReadable } from "../../shared/dates.js";
import type { HabitRecord, TodayResponse } from "../../shared/types.js";
import { api, ApiError } from "../lib/api.js";
import { HABIT_EXAMPLES, HabitModal } from "./HabitModal.js";
import { HabitManageModal } from "./HabitManageModal.js";
import { CompletionRing3D, TiltCard } from "./Surface3D.js";

interface TodayViewProps {
  userId: string;
  selectedDate: string | undefined;
  onSelectDate: (date: string | undefined) => void;
  onPendingHabitsChange?: (names: string[]) => void;
}

type SaveState = "idle" | "saving" | "saved" | "error";

export function TodayView({
  userId,
  selectedDate,
  onSelectDate,
  onPendingHabitsChange,
}: TodayViewProps) {
  const [data, setData] = useState<TodayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [pendingCheckins, setPendingCheckins] = useState<Record<string, boolean>>({});
  const [checkinStatus, setCheckinStatus] = useState<Record<string, SaveState>>({});

  const [noteText, setNoteText] = useState("");
  const [noteStatus, setNoteStatus] = useState<SaveState>("idle");
  const noteDirtyRef = useRef(false);
  const noteTimerRef = useRef<number | null>(null);

  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitRecord | null>(null);
  const [prefillExample, setPrefillExample] = useState<{ name: string; goal?: string } | null>(null);
  const [managingHabit, setManagingHabit] = useState<HabitRecord | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const draftKey = (date: string) => `quiet-steps:note-draft:${userId}:${date}`;
  const checkinDraftKey = (date: string) => `quiet-steps:checkin-draft:${userId}:${date}`;

  const fetchToday = useCallback(
    async (date?: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await api.getToday(date);
        setData(res);

        let restoredCheckins: Record<string, boolean> = {};
        try {
          const raw = localStorage.getItem(checkinDraftKey(res.date));
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object") {
              restoredCheckins = parsed;
            }
          }
        } catch {
          // ignore
        }
        setPendingCheckins(restoredCheckins);
        const restoredStatus: Record<string, SaveState> = {};
        for (const hId of Object.keys(restoredCheckins)) {
          restoredStatus[hId] = "error";
        }
        setCheckinStatus(restoredStatus);

        let savedDraft: string | null = null;
        try {
          savedDraft = localStorage.getItem(draftKey(res.date));
        } catch {
          // ignore
        }
        if (savedDraft !== null && savedDraft !== res.note.content) {
          setNoteText(savedDraft);
          noteDirtyRef.current = true;
          setNoteStatus("error");
        } else {
          setNoteText(res.note.content);
          noteDirtyRef.current = false;
          setNoteStatus(res.note.updatedAt ? "saved" : "idle");
        }

        if (res.isToday && onPendingHabitsChange) {
          const pendingNames = res.items
            .filter((i) => i.scheduledOnDate && !i.completed)
            .map((i) => i.habit.name);
          onPendingHabitsChange(pendingNames);
        }
      } catch (err) {
        setLoadError(
          err instanceof ApiError ? err.message : "Could not load your habits."
        );
      } finally {
        setLoading(false);
      }
    },
    [userId, onPendingHabitsChange]
  );

  useEffect(() => {
    void fetchToday(selectedDate);
    return () => {
      if (noteTimerRef.current) window.clearTimeout(noteTimerRef.current);
    };
  }, [selectedDate, fetchToday]);

  async function saveCheckin(habitId: string, habitName: string, targetCompleted: boolean) {
    if (!data) return;
    const date = data.date;

    setPendingCheckins((prev) => ({ ...prev, [habitId]: targetCompleted }));
    setCheckinStatus((prev) => ({ ...prev, [habitId]: "saving" }));

    try {
      await api.setCheckin({ habitId, date, completed: targetCompleted });

      setPendingCheckins((prev) => {
        const next = { ...prev };
        delete next[habitId];
        try {
          if (Object.keys(next).length === 0) {
            localStorage.removeItem(checkinDraftKey(date));
          } else {
            localStorage.setItem(checkinDraftKey(date), JSON.stringify(next));
          }
        } catch {
          // ignore
        }
        return next;
      });

      setCheckinStatus((prev) => ({ ...prev, [habitId]: "saved" }));

      setData((prev) => {
        if (!prev) return prev;
        const items = prev.items.map((item) =>
          item.habit.id === habitId ? { ...item, completed: targetCompleted } : item
        );
        const scheduledItems = items.filter((i) => i.scheduledOnDate);
        const completedCount = scheduledItems.filter((i) => i.completed).length;
        return {
          ...prev,
          items,
          completedCount,
          scheduledCount: scheduledItems.length,
        };
      });

      setLiveAnnouncement(
        `${habitName} marked ${targetCompleted ? "complete" : "not complete"}.`
      );
    } catch {
      setPendingCheckins((prev) => {
        const next = { ...prev, [habitId]: targetCompleted };
        try {
          localStorage.setItem(checkinDraftKey(date), JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setCheckinStatus((prev) => ({ ...prev, [habitId]: "error" }));
      setLiveAnnouncement(`Could not save ${habitName}. Retry available.`);
    }
  }

  async function saveNoteContent(date: string, content: string) {
    setNoteStatus("saving");
    try {
      await api.saveNote(date, content);
      noteDirtyRef.current = false;
      try {
        localStorage.removeItem(draftKey(date));
      } catch {
        // ignore
      }
      setNoteStatus("saved");
      setLiveAnnouncement("Daily note saved.");
    } catch {
      try {
        localStorage.setItem(draftKey(date), content);
      } catch {
        // ignore
      }
      setNoteStatus("error");
      setLiveAnnouncement("Could not save note. Your text is kept so you can retry.");
    }
  }

  function handleNoteChange(value: string) {
    if (!data) return;
    setNoteText(value);
    noteDirtyRef.current = true;
    setNoteStatus("idle");
    try {
      localStorage.setItem(draftKey(data.date), value);
    } catch {
      // ignore
    }
    if (noteTimerRef.current) window.clearTimeout(noteTimerRef.current);
    const targetDate = data.date;
    noteTimerRef.current = window.setTimeout(() => {
      void saveNoteContent(targetDate, value);
    }, 850);
  }

  function openNewHabitModal(example?: { name: string; goal?: string }) {
    setEditingHabit(null);
    setPrefillExample(example ?? null);
    setHabitModalOpen(true);
  }

  function openEditHabitModal(habit: HabitRecord) {
    setEditingHabit(habit);
    setPrefillExample(null);
    setHabitModalOpen(true);
  }

  if (loading && !data) {
    return (
      <div className="card" aria-busy="true">
        Loading your day...
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="card stack" role="alert">
        <p style={{ margin: 0 }}>{loadError}</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void fetchToday(selectedDate)}
        >
          Try again
        </button>
      </div>
    );
  }

  if (!data) return null;

  const canGoNext = data.date < data.userToday;
  const completedCountLive = data.items.filter((i) => {
    if (!i.scheduledOnDate) return false;
    return pendingCheckins[i.habit.id] !== undefined
      ? pendingCheckins[i.habit.id]
      : i.completed;
  }).length;

  return (
    <div className="stack">
      <div aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      {/* Top Date Banner */}
      <div className="row-between" style={{ padding: "0 2px" }}>
        <div>
          <div className="row" style={{ gap: 10 }}>
            <h1 className="display-title">
              {data.isToday ? "Today" : "Earlier day"}
            </h1>
            {!data.isToday && (
              <button
                type="button"
                className="btn btn-subtle btn-sm"
                onClick={() => onSelectDate(undefined)}
              >
                Back to Today
              </button>
            )}
          </div>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            {formatDateReadable(data.date)}
          </p>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn btn-icon"
            aria-label="Previous day"
            onClick={() => onSelectDate(addDays(data.date, -1))}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="btn btn-icon"
            aria-label="Next day"
            disabled={!canGoNext}
            onClick={() => {
              const next = addDays(data.date, 1);
              onSelectDate(next >= data.userToday ? undefined : next);
            }}
          >
            <ChevronRight size={18} />
          </button>
          {data.hasAnyHabits && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => openNewHabitModal()}
            >
              <Plus size={16} aria-hidden="true" />
              Add habit
            </button>
          )}
        </div>
      </div>

      {/* Supportive Pattern Insight */}
      {data.insight && (
        <section
          className="card notice notice-success stack-sm"
          aria-label="Gentle habit check-in suggestion"
        >
          <p style={{ margin: 0, fontWeight: 500 }}>{data.insight.message}</p>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                await api.dismissInsight(data.insight!.habitId);
                await fetchToday(selectedDate);
              }}
            >
              Keep it as is
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const target = data.items.find(
                  (i) => i.habit.id === data.insight!.habitId
                )?.habit;
                if (target) openEditHabitModal(target);
              }}
            >
              Try fewer days
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const target = data.items.find(
                  (i) => i.habit.id === data.insight!.habitId
                )?.habit;
                if (target) openEditHabitModal(target);
              }}
            >
              Make it smaller
            </button>
          </div>
        </section>
      )}

      <div className="today-grid">
        {/* Left Column: Ring + Habits */}
        <div className="stack">
          {!data.hasAnyHabits ? (
            <TiltCard className="stack" aria-label="Get started">
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  gap: 14,
                  padding: "6px 4px",
                }}
              >
                <img
                  src="/images/sanctuary.jpg"
                  alt="Balanced river stones beside a sprouting sage leaf"
                  className="empty-sanctuary-art"
                />
                <div className="stack-sm" style={{ maxWidth: 420 }}>
                  <h2 className="section-title" style={{ fontSize: "1.3rem" }}>
                    Start at your own pace
                  </h2>
                  <p className="muted" style={{ margin: 0 }}>
                    Nothing is pre-filled for you. Add one small habit when you are ready—you can pause, adjust, or archive it anytime.
                  </p>
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => openNewHabitModal()}
                >
                  <Plus size={18} aria-hidden="true" />
                  Add your first habit
                </button>
              </div>

              <div className="stack-sm">
                <span className="small">
                  Optional examples (tap one to preview and customize before saving):
                </span>
                <div className="chip-list">
                  {HABIT_EXAMPLES.map((ex) => (
                    <button
                      key={ex.name}
                      type="button"
                      className="chip-btn"
                      onClick={() => openNewHabitModal(ex)}
                    >
                      {ex.name}
                    </button>
                  ))}
                </div>
              </div>
            </TiltCard>
          ) : (
            <>
              <TiltCard
                className="stack-sm"
                aria-label="Daily completion overview"
                style={{ alignItems: "center", textAlign: "center" }}
              >
                <CompletionRing3D
                  completed={completedCountLive}
                  total={data.scheduledCount}
                />
                <p className="small" style={{ margin: 0 }}>
                  {data.scheduledCount === 0
                    ? "No habits scheduled for this day"
                    : completedCountLive === data.scheduledCount
                    ? "All scheduled habits checked off for this day."
                    : `${completedCountLive} of ${data.scheduledCount} complete`}
                </p>
              </TiltCard>

              <section className="stack-sm" aria-label="Scheduled habits">
                {data.items.length === 0 ? (
                  <div className="card">
                    <p className="muted" style={{ margin: 0 }}>
                      Nothing scheduled for {formatDateReadable(data.date)}. Rest days count as part of your rhythm.
                    </p>
                  </div>
                ) : (
                  data.items.map((item) => {
                    const effectiveCompleted =
                      pendingCheckins[item.habit.id] !== undefined
                        ? pendingCheckins[item.habit.id]
                        : item.completed;
                    const status = checkinStatus[item.habit.id] ?? "idle";

                    return (
                      <div
                        key={item.habit.id}
                        className={`habit-item ${
                          effectiveCompleted ? "is-completed" : ""
                        } ${status === "error" ? "has-error" : ""}`}
                      >
                        <button
                          type="button"
                          className="habit-toggle-btn"
                          aria-pressed={effectiveCompleted}
                          aria-label={`${item.habit.name}${
                            item.habit.goal ? `, ${item.habit.goal}` : ""
                          }, ${effectiveCompleted ? "completed" : "not completed"}`}
                          onClick={() =>
                            void saveCheckin(
                              item.habit.id,
                              item.habit.name,
                              !effectiveCompleted
                            )
                          }
                        >
                          <span className="habit-check-box" aria-hidden="true">
                            {effectiveCompleted && <Check size={17} strokeWidth={2.8} />}
                          </span>
                          <span style={{ flex: 1 }}>
                            <span className="habit-title">{item.habit.name}</span>
                            {item.habit.goal && (
                              <span className="habit-goal">{item.habit.goal}</span>
                            )}
                            {item.inactiveKindOnDate && (
                              <span className="habit-meta-pill">
                                {item.inactiveKindOnDate === "paused" ? "Paused" : "Archived"}
                              </span>
                            )}
                          </span>
                        </button>

                        {status === "error" && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ alignSelf: "center" }}
                            onClick={() =>
                              void saveCheckin(
                                item.habit.id,
                                item.habit.name,
                                effectiveCompleted
                              )
                            }
                          >
                            <RefreshCw size={14} aria-hidden="true" />
                            Retry
                          </button>
                        )}

                        {status === "saving" && (
                          <span
                            className="small"
                            style={{ alignSelf: "center", paddingRight: 6 }}
                          >
                            Saving...
                          </span>
                        )}

                        <button
                          type="button"
                          className="btn btn-subtle btn-icon"
                          style={{ alignSelf: "center" }}
                          aria-label={`Manage ${item.habit.name}`}
                          onClick={() => setManagingHabit(item.habit)}
                        >
                          <MoreHorizontal size={18} />
                        </button>
                      </div>
                    );
                  })
                )}
              </section>
            </>
          )}
        </div>

        {/* Right Column: Stacked Warm Paper Reflection Sheet */}
        <div className="stack">
          <section className="paper-stack" aria-label="Daily reflection">
            <div className="paper-stack-back" aria-hidden="true" />
            <div className="paper-stack-mid" aria-hidden="true" />

            <div className="paper-sheet stack-sm">
              <div className="row-between">
                <label htmlFor="daily-note-input" className="section-title row" style={{ gap: 8 }}>
                  <Feather size={16} aria-hidden="true" style={{ color: "var(--terracotta)" }} />
                  <span>Daily Reflection</span>
                </label>

                <span
                  className={`save-badge ${
                    noteStatus === "saved"
                      ? "is-saved"
                      : noteStatus === "error"
                      ? "is-error"
                      : ""
                  }`}
                  role="status"
                >
                  {noteStatus === "saved" && <span className="status-dot" aria-hidden="true" />}
                  {noteStatus === "saving" && "Saving..."}
                  {noteStatus === "saved" && "Saved"}
                  {noteStatus === "error" && "Couldn't save — kept locally"}
                </span>
              </div>

              <textarea
                id="daily-note-input"
                className="paper-textarea"
                placeholder="What helped or got in the way today?"
                value={noteText}
                onChange={(e) => handleNoteChange(e.target.value)}
              />

              <div className="row-between" style={{ paddingTop: 4 }}>
                <span className="small">
                  Private &amp; optional. Saves independently.
                </span>

                {noteStatus === "error" ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      if (noteTimerRef.current) window.clearTimeout(noteTimerRef.current);
                      void saveNoteContent(data.date, noteText);
                    }}
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    Retry save
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-subtle btn-sm"
                    disabled={noteStatus === "saving"}
                    onClick={() => {
                      if (noteTimerRef.current) window.clearTimeout(noteTimerRef.current);
                      void saveNoteContent(data.date, noteText);
                    }}
                  >
                    Save note
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Paused / Archived Habits Drawer */}
          {(data.pausedHabits.length > 0 || data.archivedHabits.length > 0) && (
            <section className="card stack-sm" aria-label="Paused and archived habits">
              <button
                type="button"
                className="btn btn-subtle"
                aria-expanded={showInactive}
                onClick={() => setShowInactive((v) => !v)}
                style={{ justifyContent: "space-between" }}
              >
                <span>
                  Paused &amp; archived ({data.pausedHabits.length + data.archivedHabits.length})
                </span>
                <span>{showInactive ? "Hide" : "Show"}</span>
              </button>

              {showInactive && (
                <div className="stack-sm" style={{ marginTop: 6 }}>
                  {data.pausedHabits.map((h) => (
                    <div key={h.id} className="row-between notice">
                      <div>
                        <strong>{h.name}</strong>{" "}
                        <span className="habit-meta-pill">Paused</span>
                      </div>
                      <div className="row">
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={async () => {
                            await api.habitAction(h.id, "resume");
                            await fetchToday(selectedDate);
                          }}
                        >
                          Resume
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setManagingHabit(h)}
                        >
                          Manage
                        </button>
                      </div>
                    </div>
                  ))}

                  {data.archivedHabits.map((h) => (
                    <div key={h.id} className="row-between notice">
                      <div>
                        <strong>{h.name}</strong>{" "}
                        <span className="habit-meta-pill">Archived</span>
                      </div>
                      <div className="row">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={async () => {
                            await api.habitAction(h.id, "restore");
                            await fetchToday(selectedDate);
                          }}
                        >
                          Restore
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setManagingHabit(h)}
                        >
                          Manage
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      <HabitModal
        open={habitModalOpen}
        editingHabit={editingHabit}
        prefill={prefillExample}
        userToday={data.userToday}
        onClose={() => setHabitModalOpen(false)}
        onSaved={() => fetchToday(selectedDate)}
      />

      <HabitManageModal
        habit={managingHabit}
        onClose={() => setManagingHabit(null)}
        onEdit={(h) => openEditHabitModal(h)}
        onChanged={() => fetchToday(selectedDate)}
      />
    </div>
  );
}
