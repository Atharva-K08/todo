import { Router } from "express";
import {
  listReminders,
  createReminder,
  updateReminder,
  deleteReminder,
  listUpcomingReminders,
} from "../controllers/reminder.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  createReminderValidator,
  updateReminderValidator,
} from "../validators/task.validator.js";
import { validate } from "../middleware/validate.middleware.js";

// ── Nested: /api/tasks/:taskId/reminders ────────────────────────────────────
export const taskReminderRouter = Router({ mergeParams: true });
taskReminderRouter.use(authenticate);

taskReminderRouter.get("/", listReminders);
taskReminderRouter.post("/", createReminderValidator, validate, createReminder);
taskReminderRouter.patch("/:reminderId", updateReminderValidator, validate, updateReminder);
taskReminderRouter.delete("/:reminderId", deleteReminder);

// ── Top-level: /api/reminders ────────────────────────────────────────────────
export const reminderRouter = Router();
reminderRouter.use(authenticate);
reminderRouter.get("/upcoming", listUpcomingReminders);
