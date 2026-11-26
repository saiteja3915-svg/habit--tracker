import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, CheckSquare, Settings } from "lucide-react";
import type { UserSettings } from "../shared/types.js";
import { AuthScreens } from "./components/AuthScreens.js";
import { ProgressView } from "./components/ProgressView.js";
import { SettingsView } from "./components/SettingsView.js";
import { BrandEmblem3D } from "./components/Surface3D.js";
import { TodayView } from "./components/TodayView.js";
import { api } from "./lib/api.js";
import { authClient } from "./lib/auth-client.js";
import { scheduleLocalReminder } from "./lib/notifications.js";

type Tab = "today" | "progress" | "settings";

function clearLocalDrafts() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("quiet-steps:")) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export function App() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [user, setUser] = useState<{ id: string; email: string; name: string } | null>(
    null
  );
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [tab, setTab] = useState<Tab>("today");
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [pendingHabits, setPendingHabits] = useState<string[]>([]);

  const urlParams =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const isResetRoute =
    typeof window !== "undefined" &&
    (window.location.pathname === "/reset-password" || Boolean(urlParams?.get("token")));
  const resetToken = urlParams?.get("token") ?? "";

  const loadSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const res = await api.getSettings();
      setUser(res.user);
      setSettings(res.settings);
    } catch {
      setUser(null);
      setSettings(null);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!settings) return;
    return scheduleLocalReminder(settings, pendingHabits);
  }, [settings, pendingHabits]);

  async function handleSignOut() {
    clearLocalDrafts();
    await authClient.signOut();
    setUser(null);
    setSettings(null);
    setTab("today");
    setSelectedDate(undefined);
  }

  function handleAccountDeleted() {
    clearLocalDrafts();
    setUser(null);
    setSettings(null);
    setTab("today");
    setSelectedDate(undefined);
  }

  if (checkingAuth) {
    return (
      <div className="auth-wrapper">
        <div className="card" aria-busy="true">
          Loading Quiet Steps...
        </div>
      </div>
    );
  }

  if (!user || !settings || isResetRoute) {
    return (
      <>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <AuthScreens
          initialMode={isResetRoute ? "reset" : "signin"}
          resetToken={resetToken}
          onAuthenticated={async () => {
            setTab("today");
            setSelectedDate(undefined);
            await loadSession();
          }}
        />
      </>
    );
  }

  const navItems: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
    { id: "today", label: "Today", icon: <CheckSquare size={18} aria-hidden="true" /> },
    { id: "progress", label: "Progress", icon: <BarChart3 size={18} aria-hidden="true" /> },
    { id: "settings", label: "Settings", icon: <Settings size={18} aria-hidden="true" /> },
  ];

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand">
            <BrandEmblem3D />
            <span>Quiet Steps</span>
          </div>

          <nav className="desktop-nav" aria-label="Main navigation">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="nav-btn"
                aria-current={tab === item.id ? "page" : undefined}
                onClick={() => setTab(item.id)}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main id="main-content" className="main-container" tabIndex={-1}>
        <div key={tab} className="view-stage">
          {tab === "today" && (
            <TodayView
              userId={user.id}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              onPendingHabitsChange={setPendingHabits}
            />
          )}

          {tab === "progress" && (
            <ProgressView
              onOpenDate={(d) => {
                setSelectedDate(d);
                setTab("today");
              }}
            />
          )}

          {tab === "settings" && (
            <SettingsView
              user={user}
              settings={settings}
              onSettingsUpdated={(next) => setSettings(next)}
              onSignOut={handleSignOut}
              onAccountDeleted={handleAccountDeleted}
            />
          )}
        </div>
      </main>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className="nav-btn"
            aria-current={tab === item.id ? "page" : undefined}
            onClick={() => setTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
