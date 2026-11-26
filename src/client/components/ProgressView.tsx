import React, { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  addDays,
  formatDateShort,
  formatMonthTitle,
  shiftMonth,
} from "../../shared/dates.js";
import type { DayCellStatus, ProgressResponse } from "../../shared/types.js";
import { api, ApiError } from "../lib/api.js";
import { TiltCard } from "./Surface3D.js";

interface ProgressViewProps {
  onOpenDate: (date: string) => void;
}

function dayStatusSymbol(status: DayCellStatus): string {
  switch (status) {
    case "completed":
      return "✓";
    case "scheduled_incomplete":
      return "○";
    case "in_progress_today":
      return "◐";
    case "paused":
    case "archived":
      return "⏸";
    case "not_scheduled":
    case "before_start":
      return "·";
    case "future":
      return "";
  }
}

function dayStatusLabel(date: string, status: DayCellStatus): string {
  const short = formatDateShort(date);
  switch (status) {
    case "completed":
      return `${short}: Completed`;
    case "scheduled_incomplete":
      return `${short}: Scheduled, not marked complete`;
    case "in_progress_today":
      return `${short}: Today, in progress`;
    case "paused":
      return `${short}: Paused`;
    case "archived":
      return `${short}: Archived`;
    case "not_scheduled":
      return `${short}: Not scheduled`;
    case "before_start":
      return `${short}: Before habit started`;
    case "future":
      return `${short}: Upcoming`;
  }
}

function calendarSymbol(
  s: ProgressResponse["calendarDays"][number]["statusSummary"]
): string {
  switch (s) {
    case "all_done":
      return "✓";
    case "partial":
    case "in_progress":
      return "◐";
    case "scheduled_open":
      return "○";
    case "not_scheduled":
      return "·";
    case "future":
      return "";
  }
}

function calendarDayAria(
  d: ProgressResponse["calendarDays"][number]
): string {
  const label = formatDateShort(d.date);
  switch (d.statusSummary) {
    case "future":
      return `${label}: Upcoming`;
    case "not_scheduled":
      return `${label}: Not scheduled`;
    case "all_done":
      return `${label}: ${d.completedCount} of ${d.scheduledCount} complete`;
    case "in_progress":
      return `${label} (Today): ${d.completedCount} of ${d.scheduledCount} in progress`;
    case "partial":
      return `${label}: ${d.completedCount} of ${d.scheduledCount} complete`;
    case "scheduled_open":
      return `${label}: 0 of ${d.scheduledCount} marked complete`;
  }
}

export function ProgressView({ onOpenDate }: ProgressViewProps) {
  const [mode, setMode] = useState<"week" | "month">("week");
  const [anchorDate, setAnchorDate] = useState<string | undefined>(undefined);
  const [data, setData] = useState<ProgressResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);

  const loadProgress = useCallback(
    async (m: "week" | "month", date?: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getProgress(m, date);
        setData(res);
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : "Could not load progress."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadProgress(mode, anchorDate);
  }, [mode, anchorDate, loadProgress]);

  function handleNavigate(delta: -1 | 1) {
    if (!data) return;
    if (mode === "week") {
      setAnchorDate(addDays(data.anchorDate, delta * 7));
    } else {
      setAnchorDate(shiftMonth(data.rangeStart, delta));
    }
  }

  if (loading && !data) {
    return (
      <div className="card" aria-busy="true">
        Loading your progress...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="card stack" role="alert">
        <p style={{ margin: 0 }}>{error}</p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void loadProgress(mode, anchorDate)}
        >
          Try again
        </button>
      </div>
    );
  }

  if (!data) return null;

  const periodLabel =
    mode === "week"
      ? `${formatDateShort(data.rangeStart)} – ${formatDateShort(data.rangeEnd)}`
      : formatMonthTitle(data.rangeStart);

  const weekdayHeaders =
    data.weekStart === "monday"
      ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
      : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  const chartWidth = 640;
  const chartHeight = 168;
  const plotBottom = 136;
  const plotTop = 16;
  const plotHeight = plotBottom - plotTop;
  const points = data.dailyChart;
  const stepX = chartWidth / Math.max(points.length, 1);
  const barWidth = Math.max(8, Math.min(38, stepX * 0.62));

  return (
    <div className="stack narrow-container">
      {/* Controls & Overall Summary */}
      <TiltCard className="stack-sm" aria-label="Progress summary">
        <div className="row-between">
          <h1 className="display-title" style={{ fontSize: "1.6rem" }}>
            Progress
          </h1>

          <div className="segmented" role="group" aria-label="View period">
            <button
              type="button"
              aria-pressed={mode === "week"}
              onClick={() => {
                setMode("week");
                setAnchorDate(undefined);
              }}
            >
              Week
            </button>
            <button
              type="button"
              aria-pressed={mode === "month"}
              onClick={() => {
                setMode("month");
                setAnchorDate(undefined);
              }}
            >
              Month
            </button>
          </div>
        </div>

        <div className="row-between">
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-icon"
              aria-label={`Previous ${mode}`}
              onClick={() => handleNavigate(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <strong style={{ minWidth: 160, textAlign: "center" }}>
              {periodLabel}
            </strong>
            <button
              type="button"
              className="btn btn-icon"
              aria-label={`Next ${mode}`}
              onClick={() => handleNavigate(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>

          {anchorDate && (
            <button
              type="button"
              className="btn btn-subtle btn-sm"
              onClick={() => setAnchorDate(undefined)}
            >
              Jump to current
            </button>
          )}
        </div>

        <div className="kpi-grid">
          <div className="kpi-tile">
            <div className="small">Finished days</div>
            <div className="kpi-value">{data.summary.headline}</div>
          </div>
          <div className="kpi-tile">
            <div className="small">Current day</div>
            <div className="kpi-value" style={{ fontSize: "1.05rem" }}>
              {data.summary.subline}
            </div>
          </div>
          <div className="kpi-tile">
            <div className="small">Period context</div>
            <div className="small" style={{ marginTop: 4, color: "var(--text-primary)" }}>
              {data.comparison.message}
            </div>
          </div>
        </div>
      </TiltCard>

      {/* Daily Completion Chart */}
      <section className="card stack-sm" aria-label="Daily completion chart">
        <div className="row-between">
          <h2 className="section-title">Daily rhythm</h2>
          <button
            type="button"
            className="btn btn-subtle btn-sm"
            aria-expanded={showTable}
            onClick={() => setShowTable((v) => !v)}
          >
            {showTable ? "Hide table" : "View as table"}
          </button>
        </div>

        <p className="muted" style={{ margin: 0 }}>
          {data.chartSummary}
        </p>

        <div style={{ width: "100%", overflowX: "auto" }}>
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            width="100%"
            height="170"
            role="img"
            aria-label={data.chartSummary}
            style={{ display: "block", minWidth: mode === "month" ? 520 : 280 }}
          >
            <defs>
              <pattern
                id="today-hatch"
                width="6"
                height="6"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <rect width="6" height="6" fill="#e6f0eb" />
                <line x1="0" y1="0" x2="0" y2="6" stroke="#276249" strokeWidth="2.5" />
              </pattern>
            </defs>

            {/* Horizontal baseline & 50%/100% guides */}
            <line
              x1="0"
              y1={plotTop}
              x2={chartWidth}
              y2={plotTop}
              stroke="#ebe7de"
              strokeDasharray="3 3"
            />
            <line
              x1="0"
              y1={plotTop + plotHeight / 2}
              x2={chartWidth}
              y2={plotTop + plotHeight / 2}
              stroke="#ebe7de"
              strokeDasharray="3 3"
            />
            <line
              x1="0"
              y1={plotBottom}
              x2={chartWidth}
              y2={plotBottom}
              stroke="#bdb4a4"
            />

            {points.map((p, idx) => {
              const cx = idx * stepX + stepX / 2;
              const x = cx - barWidth / 2;
              const showLabel =
                mode === "week" || idx === 0 || idx === points.length - 1 || idx % 5 === 0;

              let barEl: React.ReactNode = null;
              if (p.isFuture) {
                barEl = (
                  <rect
                    x={x}
                    y={plotBottom - 4}
                    width={barWidth}
                    height={4}
                    rx={2}
                    fill="#ebe7de"
                  />
                );
              } else if (p.scheduledCount === 0) {
                barEl = (
                  <circle
                    cx={cx}
                    cy={plotBottom - 8}
                    r={3}
                    fill="#9aa39d"
                  />
                );
              } else {
                const rate = p.rate ?? 0;
                const h = Math.max(8, Math.round((rate / 100) * plotHeight));
                const y = plotBottom - h;
                barEl = (
                  <g>
                    {p.isToday ? (
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={h}
                        rx={5}
                        fill="url(#today-hatch)"
                        stroke="#245e45"
                        strokeWidth={1.5}
                        strokeDasharray="3 2"
                        className="chart-bar-anim"
                        style={{ animationDelay: `${idx * 18}ms` }}
                      />
                    ) : rate === 0 ? (
                      <rect
                        x={x}
                        y={plotBottom - 14}
                        width={barWidth}
                        height={14}
                        rx={5}
                        fill="#ffffff"
                        stroke="#7a847e"
                        strokeWidth={1.5}
                        strokeDasharray="3 2"
                      />
                    ) : (
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={h}
                        rx={5}
                        fill="#245e45"
                        className="chart-bar-anim"
                        style={{ animationDelay: `${idx * 18}ms` }}
                      />
                    )}
                    {mode === "week" && (
                      <text
                        x={cx}
                        y={Math.max(12, y - 4)}
                        textAnchor="middle"
                        fontSize="11"
                        fill="#4c5650"
                      >
                        {p.completedCount}/{p.scheduledCount}
                      </text>
                    )}
                  </g>
                );
              }

              return (
                <g key={p.date}>
                  <title>
                    {p.isFuture
                      ? `${p.label}: Upcoming`
                      : p.scheduledCount === 0
                      ? `${p.label}: Not scheduled`
                      : `${p.label}: ${p.completedCount} of ${p.scheduledCount} (${p.rate}%)`}
                  </title>
                  {barEl}
                  {showLabel && (
                    <text
                      x={cx}
                      y={156}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight={p.isToday ? "700" : "500"}
                      fill={p.isToday ? "#276249" : "#4c5650"}
                    >
                      {p.shortLabel}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <div className="legend-row" aria-label="Chart legend">
          <span className="legend-item">
            <span
              aria-hidden="true"
              style={{
                width: 12,
                height: 12,
                borderRadius: 3,
                background: "#276249",
                display: "inline-block",
              }}
            />
            Finished day
          </span>
          <span className="legend-item">
            <span
              aria-hidden="true"
              style={{
                width: 12,
                height: 12,
                borderRadius: 3,
                border: "1.5px dashed #276249",
                background: "#e6f0eb",
                display: "inline-block",
              }}
            />
            Today (in progress)
          </span>
          <span className="legend-item">
            <span
              aria-hidden="true"
              style={{
                width: 12,
                height: 12,
                borderRadius: 3,
                border: "1.5px dashed #7a847e",
                display: "inline-block",
              }}
            />
            Scheduled, 0 marked
          </span>
          <span className="legend-item">
            <span aria-hidden="true">·</span>
            Not scheduled
          </span>
        </div>

        {showTable && (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-subtle)", textAlign: "left" }}>
                  <th style={{ padding: "6px 8px" }}>Date</th>
                  <th style={{ padding: "6px 8px" }}>Status</th>
                  <th style={{ padding: "6px 8px" }}>Completed</th>
                </tr>
              </thead>
              <tbody>
                {data.dailyChart.map((p) => (
                  <tr
                    key={p.date}
                    style={{ borderBottom: "1px solid var(--border-subtle)" }}
                  >
                    <td style={{ padding: "6px 8px" }}>{p.label}</td>
                    <td style={{ padding: "6px 8px" }}>
                      {p.isFuture
                        ? "Upcoming"
                        : p.isToday
                        ? "In progress"
                        : p.scheduledCount === 0
                        ? "Not scheduled"
                        : "Finished"}
                    </td>
                    <td style={{ padding: "6px 8px" }}>
                      {p.isFuture || p.scheduledCount === 0
                        ? "—"
                        : `${p.completedCount} of ${p.scheduledCount} (${p.rate}%)`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Calendar Grid */}
      <section className="card stack-sm" aria-label="Calendar grid">
        <h2 className="section-title">Calendar pattern</h2>
        <p className="small" style={{ margin: 0 }}>
          Tap any past or current day to review or adjust check-ins.
        </p>

        <div className="calendar-grid" role="grid" aria-label={`${periodLabel} calendar`}>
          {weekdayHeaders.map((wd) => (
            <div key={wd} className="calendar-head" role="columnheader">
              {wd}
            </div>
          ))}

          {data.calendarDays.map((d) => (
            <button
              key={d.date}
              type="button"
              disabled={d.isFuture}
              className={`calendar-cell status-${d.statusSummary} ${
                !d.isInPeriod ? "outside-period" : ""
              } ${d.isToday ? "is-today" : ""}`}
              aria-label={calendarDayAria(d)}
              onClick={() => onOpenDate(d.date)}
            >
              <span>{d.dayOfMonth}</span>
              <span className="status-symbol" aria-hidden="true">
                {calendarSymbol(d.statusSummary)}
              </span>
            </button>
          ))}
        </div>

        <div className="legend-row">
          <span className="legend-item">✓ All scheduled done</span>
          <span className="legend-item">◐ Partial / In progress</span>
          <span className="legend-item">○ Scheduled, open</span>
          <span className="legend-item">· Not scheduled</span>
        </div>
      </section>

      {/* Per-Habit Breakdown */}
      <section className="card stack-sm" aria-label="Per-habit breakdown">
        <h2 className="section-title">By habit</h2>

        {data.habitBreakdowns.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No habits existed during this period yet.
          </p>
        ) : (
          <div className="stack-sm">
            {data.habitBreakdowns.map((hb) => (
              <div
                key={hb.habitId}
                style={{
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--radius-md)",
                  padding: 14,
                }}
              >
                <div className="row-between">
                  <div>
                    <strong>{hb.name}</strong>
                    {hb.status !== "active" && (
                      <span className="habit-meta-pill" style={{ marginLeft: 8 }}>
                        {hb.status}
                      </span>
                    )}
                    <div className="small">
                      {hb.scheduleSummary}
                      {hb.goal ? ` · ${hb.goal}` : ""}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontWeight: 700 }}>
                      {hb.finishedScheduled === 0
                        ? "No finished occurrences"
                        : `${hb.finishedCompleted} of ${hb.finishedScheduled} (${hb.finishedRate}%)`}
                    </div>
                    <div className="small">
                      Streak: {hb.currentStreak}
                      {hb.todayScheduled
                        ? hb.todayCompleted
                          ? " · Today done"
                          : " · Today in progress"
                        : ""}
                    </div>
                  </div>
                </div>

                <div
                  className="mini-strip"
                  aria-label={`${hb.name} daily occurrences`}
                >
                  {hb.days.map((day) => (
                    <span
                      key={day.date}
                      className={`mini-cell st-${day.status}`}
                      title={dayStatusLabel(day.date, day.status)}
                      aria-label={dayStatusLabel(day.date, day.status)}
                    >
                      {dayStatusSymbol(day.status)}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
