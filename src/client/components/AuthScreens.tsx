import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { authClient } from "../lib/auth-client.js";
import { api } from "../lib/api.js";
import { BrandEmblem3D } from "./Surface3D.js";

type AuthMode = "signin" | "signup" | "forgot" | "reset";

interface AuthScreensProps {
  initialMode?: AuthMode;
  resetToken?: string;
  onAuthenticated: () => Promise<void>;
}

export function AuthScreens({
  initialMode = "signin",
  resetToken: initialToken = "",
  onAuthenticated,
}: AuthScreensProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [token, setToken] = useState(initialToken);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  function switchMode(next: AuthMode) {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
    setShowPassword(false);
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await authClient.signIn.email({
        email: email.trim(),
        password,
      });
      if (res.error) {
        setErrorMsg(res.error.message ?? "Could not sign in. Please check your details.");
        return;
      }
      await onAuthenticated();
    } catch {
      setErrorMsg("Unable to reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setErrorMsg("Please choose a password of at least 8 characters.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const cleanEmail = email.trim();
      const displayName = name.trim() || cleanEmail.split("@")[0] || "Friend";
      const res = await authClient.signUp.email({
        email: cleanEmail,
        password,
        name: displayName,
      });
      if (res.error) {
        setErrorMsg(res.error.message ?? "Could not create your account.");
        return;
      }
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (tz) {
          await api.updateSettings({ timezone: tz });
        }
      } catch {
        // non-fatal, defaults to UTC
      }
      await onAuthenticated();
    } catch {
      setErrorMsg("Unable to reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const redirectTo = `${window.location.origin}/reset-password`;
      await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo,
      });
      setInfoMsg(
        "If an account exists for that email, a reset link has been sent."
      );
    } catch {
      setErrorMsg("Unable to process your request right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (!token.trim()) {
      setErrorMsg("Missing reset token. Please open the reset link again.");
      return;
    }
    if (password.length < 8) {
      setErrorMsg("Please choose a password of at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await authClient.resetPassword({
        newPassword: password,
        token: token.trim(),
      });
      if (res.error) {
        setErrorMsg(
          res.error.message ??
            "This reset link is invalid or has expired. You can request a new one."
        );
        return;
      }
      setPassword("");
      setConfirmPassword("");
      setMode("signin");
      setInfoMsg("Your password has been updated. Sign in with your new password.");
      if (window.location.pathname === "/reset-password") {
        window.history.replaceState({}, "", "/");
      }
    } catch {
      setErrorMsg("Unable to reset password right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrapper">
      <main id="main-content" className="auth-sanctuary view-stage" tabIndex={-1}>
        {/* Botanical Artwork Panel */}
        <aside className="auth-art-panel" aria-label="Quiet Steps introduction">
          <img
            src="/images/sanctuary.jpg"
            alt="Three smooth balanced river stones beside a sprouting sage leaf in soft morning light"
            className="auth-art-img"
          />
          <div className="auth-art-caption stack-sm" style={{ gap: 6 }}>
            <h2 className="section-title" style={{ fontSize: "1.3rem" }}>
              Small steps, kept privately.
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              A calm space for daily rhythms—no streaks shaming, no noise, and everything private by default.
            </p>
          </div>
        </aside>

        {/* Auth Form Panel */}
        <section className="auth-form-panel stack">
          <div className="row brand">
            <BrandEmblem3D />
            <div>
              <h1 className="page-title" style={{ fontSize: "1.45rem" }}>
                Quiet Steps
              </h1>
              <p className="small" style={{ margin: 0 }}>
                Supportive habit tracking
              </p>
            </div>
          </div>

          {(mode === "signin" || mode === "signup") && (
            <div className="auth-tabs" role="tablist" aria-label="Account access">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "signin"}
                className="auth-tab"
                onClick={() => switchMode("signin")}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "signup"}
                className="auth-tab"
                onClick={() => switchMode("signup")}
              >
                Create account
              </button>
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="notice notice-warn">
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div role="status" className="notice notice-success">
              {infoMsg}
            </div>
          )}

          {mode === "signin" && (
            <form className="stack" onSubmit={handleSignIn} method="post">
              <div className="field">
                <label htmlFor="signin-email">Email</label>
                <input
                  id="signin-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="signin-password">Password</label>
                <div className="input-wrap">
                  <input
                    id="signin-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    className="input"
                    style={{ paddingRight: 46 }}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="pw-toggle-btn"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "Signing in..." : "Sign in"}
              </button>

              <button
                type="button"
                className="btn btn-subtle"
                onClick={() => switchMode("forgot")}
              >
                Forgot password?
              </button>
            </form>
          )}

          {mode === "signup" && (
            <form className="stack" onSubmit={handleSignUp} method="post">
              <div className="field">
                <label htmlFor="signup-name">Name (optional)</label>
                <input
                  id="signup-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  className="input"
                  placeholder="How should we greet you?"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="signup-email">Email</label>
                <input
                  id="signup-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="signup-password">Password</label>
                <div className="input-wrap">
                  <input
                    id="signup-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    className="input"
                    style={{ paddingRight: 46 }}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="pw-toggle-btn"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                <span className="small">At least 8 characters. Password managers supported.</span>
              </div>

              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "Creating account..." : "Create private account"}
              </button>
            </form>
          )}

          {mode === "forgot" && (
            <form className="stack" onSubmit={handleForgot} method="post">
              <h2 className="section-title">Reset your password</h2>
              <p className="muted" style={{ margin: 0 }}>
                Enter your email address and we will send an expiring, single-use reset link if an account exists.
              </p>
              <div className="field">
                <label htmlFor="forgot-email">Email</label>
                <input
                  id="forgot-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "Sending..." : "Send reset link"}
              </button>

              <button
                type="button"
                className="btn btn-subtle"
                onClick={() => switchMode("signin")}
              >
                Back to sign in
              </button>
            </form>
          )}

          {mode === "reset" && (
            <form className="stack" onSubmit={handleReset} method="post">
              <h2 className="section-title">Choose a new password</h2>

              {!initialToken && (
                <div className="field">
                  <label htmlFor="reset-token">Reset token</label>
                  <input
                    id="reset-token"
                    name="token"
                    type="text"
                    required
                    className="input"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                  />
                </div>
              )}

              <div className="field">
                <label htmlFor="reset-password">New password</label>
                <input
                  id="reset-password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="reset-confirm">Confirm new password</label>
                <input
                  id="reset-confirm"
                  name="confirmPassword"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? "Updating..." : "Update password"}
              </button>

              <button
                type="button"
                className="btn btn-subtle"
                onClick={() => switchMode("signin")}
              >
                Back to sign in
              </button>
            </form>
          )}

          <p className="small" style={{ margin: 0 }}>
            Your habits and reflections are private by default and stored only for your account.
          </p>
        </section>
      </main>
    </div>
  );
}
