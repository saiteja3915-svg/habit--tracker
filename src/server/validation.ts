import { z } from "zod";
import { isValidISODate, isValidTimeZone } from "../shared/dates.js";

export const isoDateSchema = z
  .string()
  .refine((val) => isValidISODate(val), { message: "Invalid YYYY-MM-DD date" });

export const weekdayArraySchema = z
  .array(z.number().int().min(0).max(6))
  .transform((arr) => Array.from(new Set(arr)).sort((a, b) => a - b));

export const createHabitSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Please enter a habit name.")
      .max(100, "Habit name must be 100 characters or fewer."),
    goal: z
      .string()
      .trim()
      .max(200, "Goal must be 200 characters or fewer.")
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    scheduleType: z.enum(["daily", "weekdays"]).default("daily"),
    weekdays: weekdayArraySchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (val.scheduleType === "weekdays") {
      if (!val.weekdays || val.weekdays.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["weekdays"],
          message: "Select at least one day of the week.",
        });
      }
    }
  });

export const updateHabitSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Please enter a habit name.")
      .max(100, "Habit name must be 100 characters or fewer.")
      .optional(),
    goal: z
      .string()
      .trim()
      .max(200, "Goal must be 200 characters or fewer.")
      .optional()
      .nullable()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
    scheduleType: z.enum(["daily", "weekdays"]).optional(),
    weekdays: weekdayArraySchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (val.scheduleType === "weekdays" && (!val.weekdays || val.weekdays.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["weekdays"],
        message: "Select at least one day of the week.",
      });
    }
  });

export const checkinSchema = z.object({
  habitId: z.string().trim().min(1).max(128),
  date: isoDateSchema,
  completed: z.boolean(),
});

export const noteSchema = z.object({
  content: z
    .string()
    .max(10000, "Note must be 10,000 characters or fewer."),
});

export const updateSettingsSchema = z.object({
  timezone: z
    .string()
    .trim()
    .refine((tz) => isValidTimeZone(tz), { message: "Invalid timezone" })
    .optional(),
  weekStart: z.enum(["monday", "sunday"]).optional(),
  remindersEnabled: z.boolean().optional(),
  reminderTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be HH:MM")
    .optional(),
  reminderShowDetails: z.boolean().optional(),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1, "Password is required").max(128),
  confirmation: z.literal("DELETE"),
});
