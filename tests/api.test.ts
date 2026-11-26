import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.js";

async function createTestServer(opts: {
  nowIso?: string;
  resetPasswordTokenExpiresIn?: number;
  disableRateLimit?: boolean;
} = {}) {
  const sentEmails: Array<{ to: string; resetUrl: string }> = [];
  let currentNow = new Date(opts.nowIso ?? "2026-11-27T09:00:00Z"); // Friday morning UTC

  const { app, db } = await createApp({
    dbPath: ":memory:",
    baseURL: "http://localhost:3000",
    disableRateLimit: opts.disableRateLimit ?? true,
    resetPasswordTokenExpiresIn: opts.resetPasswordTokenExpiresIn ?? 1800,
    getNow: () => currentNow,
    emailService: {
      async sendPasswordReset(payload) {
        sentEmails.push(payload);
      },
    },
  });

  return {
    app,
    db,
    sentEmails,
    setNow(iso: string) {
      currentNow = new Date(iso);
    },
  };
}

describe("Accounts, privacy, ownership, check-ins, and progress API", () => {
  it("supports sign-up, onboarding empty state, check-in, note, sign-out, login persistence, and strict cross-account isolation", async () => {
    const { app } = await createTestServer();
    const agentA = request.agent(app);
    const agentB = request.agent(app);

    // 1. User A signs up
    const signupA = await agentA.post("/api/auth/sign-up/email").send({
      email: "alice@example.com",
      password: "Password123!",
      name: "Alice",
    });
    expect(signupA.status).toBe(200);

    // Empty state on Today
    const todayEmpty = await agentA.get("/api/today");
    expect(todayEmpty.status).toBe(200);
    expect(todayEmpty.body.hasAnyHabits).toBe(false);
    expect(todayEmpty.body.items).toEqual([]);

    // User A creates a habit (only name required, defaults to daily)
    const createHabitRes = await agentA.post("/api/habits").send({
      name: "Drink water",
    });
    expect(createHabitRes.status).toBe(201);
    const habitAId = createHabitRes.body.habit.id;
    expect(createHabitRes.body.habit.schedules[0].scheduleType).toBe("daily");

    // User A checks it off (and repeated taps are idempotent!)
    const checkin1 = await agentA.put("/api/checkins").send({
      habitId: habitAId,
      date: "2026-11-27",
      completed: true,
    });
    expect(checkin1.status).toBe(200);
    const checkin2 = await agentA.put("/api/checkins").send({
      habitId: habitAId,
      date: "2026-11-27",
      completed: true,
    });
    expect(checkin2.status).toBe(200);

    // User A writes a private note without needing any extra step
    const noteRes = await agentA.put("/api/notes/2026-11-27").send({
      content: "Quiet morning helped me stay steady.",
    });
    expect(noteRes.status).toBe(200);

    // Reject future check-in
    const futureRes = await agentA.put("/api/checkins").send({
      habitId: habitAId,
      date: "2026-11-28",
      completed: true,
    });
    expect(futureRes.status).toBe(400);

    // User A signs out
    const signoutA = await agentA.post("/api/auth/sign-out").send({});
    expect(signoutA.status).toBe(200);

    // Protected route rejects unauthenticated access
    const unauthToday = await agentA.get("/api/today");
    expect(unauthToday.status).toBe(401);

    // User A signs back in and sees the same habit, check-in, and note
    const signinA = await agentA.post("/api/auth/sign-in/email").send({
      email: "alice@example.com",
      password: "Password123!",
    });
    expect(signinA.status).toBe(200);

    const todayAfterLogin = await agentA.get("/api/today");
    expect(todayAfterLogin.status).toBe(200);
    expect(todayAfterLogin.body.completedCount).toBe(1);
    expect(todayAfterLogin.body.scheduledCount).toBe(1);
    expect(todayAfterLogin.body.note.content).toBe(
      "Quiet morning helped me stay steady."
    );

    // 2. Second account User B cannot read or modify User A's records even knowing habitAId
    const signupB = await agentB.post("/api/auth/sign-up/email").send({
      email: "bob@example.com",
      password: "Password456!",
      name: "Bob",
    });
    expect(signupB.status).toBe(200);

    const bobHabits = await agentB.get("/api/habits");
    expect(bobHabits.status).toBe(200);
    expect(bobHabits.body.habits).toEqual([]);

    const bobPatchA = await agentB
      .patch(`/api/habits/${habitAId}`)
      .send({ name: "Hacked" });
    expect(bobPatchA.status).toBe(404);

    const bobCheckinA = await agentB.put("/api/checkins").send({
      habitId: habitAId,
      date: "2026-11-27",
      completed: false,
    });
    expect(bobCheckinA.status).toBe(404);

    const bobDeleteA = await agentB.delete(`/api/habits/${habitAId}`);
    expect(bobDeleteA.status).toBe(404);

    const bobExport = await agentB.get("/api/export");
    expect(bobExport.status).toBe(200);
    expect(bobExport.body.habits).toEqual([]);
    expect(bobExport.body.notes).toEqual([]);
  });

  it("handles generic password reset confirmation, single-use tokens, and token expiry", async () => {
    const { app, sentEmails } = await createTestServer({
      resetPasswordTokenExpiresIn: 1800,
    });

    await request(app).post("/api/auth/sign-up/email").send({
      email: "resetme@example.com",
      password: "OldPassword123!",
      name: "Reset User",
    });

    // Request reset for existing vs non-existing email returns identical generic status & body
    const resExisting = await request(app)
      .post("/api/auth/request-password-reset")
      .send({
        email: "resetme@example.com",
        redirectTo: "http://localhost:3000/reset-password",
      });
    const resMissing = await request(app)
      .post("/api/auth/request-password-reset")
      .send({
        email: "nobody@example.com",
        redirectTo: "http://localhost:3000/reset-password",
      });

    expect(resExisting.status).toBe(200);
    expect(resMissing.status).toBe(200);
    expect(resExisting.body).toEqual(resMissing.body);

    expect(sentEmails).toHaveLength(1);
    const resetUrl = new URL(sentEmails[0].resetUrl);
    // Verify the callback redirect URL validates token and redirects to ?token=...
    const callbackRes = await request(app).get(resetUrl.pathname + resetUrl.search);
    expect(callbackRes.status).toBe(302);
    const redirectLocation = new URL(callbackRes.headers.location);
    const token = redirectLocation.searchParams.get("token");
    expect(token).toBeTruthy();

    // Use reset token once
    const resetRes = await request(app).post("/api/auth/reset-password").send({
      newPassword: "NewPassword456!",
      token,
    });
    expect(resetRes.status).toBe(200);

    // Reusing the same token fails (single-use)
    const reuseRes = await request(app).post("/api/auth/reset-password").send({
      newPassword: "AnotherPassword789!",
      token,
    });
    expect(reuseRes.status).toBeGreaterThanOrEqual(400);

    // Expired reset token is rejected
    const expiredServer = await createTestServer({ resetPasswordTokenExpiresIn: 1 });
    await request(expiredServer.app).post("/api/auth/sign-up/email").send({
      email: "exp@example.com",
      password: "Password123!",
      name: "Exp",
    });
    await request(expiredServer.app).post("/api/auth/request-password-reset").send({
      email: "exp@example.com",
      redirectTo: "http://localhost:3000/reset-password",
    });
    const expUrl = new URL(expiredServer.sentEmails[0].resetUrl);
    const expToken = expUrl.pathname.split("/").pop();
    await new Promise((r) => setTimeout(r, 1200));
    const expResetRes = await request(expiredServer.app)
      .post("/api/auth/reset-password")
      .send({ newPassword: "NewPassword123!", token: expToken });
    expect(expResetRes.status).toBeGreaterThanOrEqual(400);

    // Old password fails, new password succeeds
    const badLogin = await request(app).post("/api/auth/sign-in/email").send({
      email: "resetme@example.com",
      password: "OldPassword123!",
    });
    expect(badLogin.status).toBeGreaterThanOrEqual(400);

    const goodLogin = await request(app).post("/api/auth/sign-in/email").send({
      email: "resetme@example.com",
      password: "NewPassword456!",
    });
    expect(goodLogin.status).toBe(200);
  });

  it("verifies schedule edits apply going forward and MWF Friday morning API response", async () => {
    // Start clock on Monday 2026-11-23
    const { app, setNow } = await createTestServer({
      nowIso: "2026-11-23T09:00:00Z",
    });
    const agent = request.agent(app);

    await agent.post("/api/auth/sign-up/email").send({
      email: "mwf@example.com",
      password: "Password123!",
      name: "MWF",
    });

    // Create daily habit on Monday, check off Mon & Tue
    const hRes = await agent.post("/api/habits").send({
      name: "Walk for 10 minutes",
      goal: "Around the block",
      scheduleType: "daily",
    });
    const hId = hRes.body.habit.id;

    await agent
      .put("/api/checkins")
      .send({ habitId: hId, date: "2026-11-23", completed: true });
    setNow("2026-11-24T09:00:00Z");
    await agent
      .put("/api/checkins")
      .send({ habitId: hId, date: "2026-11-24", completed: true });

    // Edit schedule on Wednesday to MWF going forward
    setNow("2026-11-25T09:00:00Z");
    await agent.patch(`/api/habits/${hId}`).send({
      scheduleType: "weekdays",
      weekdays: [1, 3, 5],
    });
    // Check off Wednesday
    await agent
      .put("/api/checkins")
      .send({ habitId: hId, date: "2026-11-25", completed: true });

    // Move to Friday morning
    setNow("2026-11-27T09:00:00Z");
    const progress = await agent.get("/api/progress?mode=week&date=2026-11-27");
    expect(progress.status).toBe(200);
    // Mon (daily, done) + Tue (daily, done) + Wed (MWF, done) + Thu (MWF not scheduled) = 3 of 3 finished!
    expect(progress.body.summary.finishedScheduled).toBe(3);
    expect(progress.body.summary.finishedCompleted).toBe(3);
    expect(progress.body.summary.finishedRate).toBe(100);
    expect(progress.body.summary.todayScheduled).toBe(1);
    expect(progress.body.summary.todayCompleted).toBe(0);
    expect(progress.body.habitBreakdowns[0].currentStreak).toBe(3);
  });

  it("supports account deletion only after password re-authentication and confirmation", async () => {
    const { app, db } = await createTestServer();
    const agent = request.agent(app);

    await agent.post("/api/auth/sign-up/email").send({
      email: "delete@example.com",
      password: "Password123!",
      name: "Del",
    });
    await agent.post("/api/habits").send({ name: "Read 5 pages" });

    // Wrong password rejected
    const badDel = await agent.post("/api/account/delete").send({
      password: "WrongPassword!",
      confirmation: "DELETE",
    });
    expect(badDel.status).toBe(400);

    // Correct password + confirmation deletes user & cascades all data
    const goodDel = await agent.post("/api/account/delete").send({
      password: "Password123!",
      confirmation: "DELETE",
    });
    expect(goodDel.status).toBe(200);

    const remainingHabits = db.prepare("SELECT COUNT(*) as c FROM habits").get() as {
      c: number;
    };
    expect(remainingHabits.c).toBe(0);

    const afterSession = await agent.get("/api/today");
    expect(afterSession.status).toBe(401);
  });

  it("supports pause, resume, archive, restore, permanent delete, empty week, and CSV/JSON exports without logging secrets", async () => {
    const logged: string[] = [];
    const origLog = console.log;
    const origErr = console.error;
    console.log = (...args: unknown[]) => logged.push(args.map(String).join(" "));
    console.error = (...args: unknown[]) => logged.push(args.map(String).join(" "));

    try {
      const { app, setNow } = await createTestServer({
        nowIso: "2026-11-23T09:00:00Z", // Monday
      });
      const agent = request.agent(app);

      await agent.post("/api/auth/sign-up/email").send({
        email: "lifecycle@example.com",
        password: "SuperSecretPassword99!",
        name: "Life",
      });

      const hRes = await agent.post("/api/habits").send({
        name: "Stretch",
        goal: "5 mins",
      });
      const hId = hRes.body.habit.id;

      // Empty prior week shows "No scheduled habits", not 0%
      const emptyWeek = await agent.get("/api/progress?mode=week&date=2026-11-09");
      expect(emptyWeek.status).toBe(200);
      expect(emptyWeek.body.summary.headline).toBe("No scheduled habits");

      // Check off Monday, then pause on Monday (preserves Monday check-in, paused from Tuesday)
      await agent
        .put("/api/checkins")
        .send({ habitId: hId, date: "2026-11-23", completed: true });
      const pauseRes = await agent.post(`/api/habits/${hId}/pause`);
      expect(pauseRes.status).toBe(200);
      expect(pauseRes.body.habit.status).toBe("paused");

      // Resume on Wednesday
      setNow("2026-11-25T09:00:00Z");
      const resumeRes = await agent.post(`/api/habits/${hId}/resume`);
      expect(resumeRes.status).toBe(200);
      expect(resumeRes.body.habit.status).toBe("active");

      // Archive, verify hidden from Today, then restore
      const archRes = await agent.post(`/api/habits/${hId}/archive`);
      expect(archRes.status).toBe(200);
      expect(archRes.body.habit.status).toBe("archived");
      const todayArch = await agent.get("/api/today");
      expect(todayArch.body.items).toHaveLength(0);
      expect(todayArch.body.archivedHabits).toHaveLength(1);

      const restRes = await agent.post(`/api/habits/${hId}/restore`);
      expect(restRes.status).toBe(200);
      expect(restRes.body.habit.status).toBe("active");

      // Write private journal note and export JSON & CSV
      const secretNote = "Private journal entry xyz123";
      await agent.put("/api/notes/2026-11-25").send({ content: secretNote });

      const jsonExport = await agent.get("/api/export?format=json");
      expect(jsonExport.status).toBe(200);
      expect(jsonExport.body.habits).toHaveLength(1);
      expect(jsonExport.body.notes[0].content).toBe(secretNote);

      const csvExport = await agent.get("/api/export?format=csv");
      expect(csvExport.status).toBe(200);
      expect(csvExport.text).toContain("Stretch");
      expect(csvExport.text).toContain(secretNote);

      // Permanent delete removes habit & history
      const delRes = await agent.delete(`/api/habits/${hId}`);
      expect(delRes.status).toBe(200);
      const habitsAfter = await agent.get("/api/habits");
      expect(habitsAfter.body.habits).toEqual([]);

      // Ensure password, tokens, and journal note never appeared in logs
      const allLogs = logged.join("\n");
      expect(allLogs).not.toContain("SuperSecretPassword99!");
      expect(allLogs).not.toContain(secretNote);
    } finally {
      console.log = origLog;
      console.error = origErr;
    }
  });

  it("rate-limits excessive login attempts", async () => {
    const { app } = await createTestServer({ disableRateLimit: false });
    let hit429 = false;
    for (let i = 0; i < 18; i++) {
      const res = await request(app).post("/api/auth/sign-in/email").send({
        email: "nobody@example.com",
        password: "WrongPassword!",
      });
      if (res.status === 429) {
        hit429 = true;
        break;
      }
    }
    expect(hit429).toBe(true);
  });
});
