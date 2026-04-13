import mongoose from "mongoose";
import Task from "../models/Task.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { DEFAULT_PRE_ALERT_MINUTES } from "../config/constants.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

async function getOwnedTask(taskId, userId) {
  if (!mongoose.isValidObjectId(taskId)) throw ApiError.badRequest("Invalid task ID");

  const task = await Task.findOne({
    _id: taskId,
    status: { $ne: "deleted" },
    owner: userId,
  });

  if (!task) throw ApiError.notFound("Task not found or access denied");
  return task;
}

/**
 * Computes the stored pre_alert_at date.
 * Returns null when pre_alert_minutes is 0 (disabled).
 */
function computePreAlertAt(remindAt, preAlertMinutes) {
  if (!preAlertMinutes || preAlertMinutes <= 0) return null;
  return new Date(new Date(remindAt).getTime() - preAlertMinutes * 60 * 1000);
}

// ── Controllers ───────────────────────────────────────────────────────────────

export const listReminders = asyncHandler(async (req, res) => {
  const task = await getOwnedTask(req.params.taskId, req.user._id);

  const reminders = [...task.reminders].sort(
    (a, b) => new Date(a.remind_at) - new Date(b.remind_at)
  );

  return ApiResponse.ok(res, { reminders, total: reminders.length });
});

export const createReminder = asyncHandler(async (req, res) => {
  const task = await getOwnedTask(req.params.taskId, req.user._id);

  const {
    message,
    remind_at,
    reason = "general",
    pre_alert_minutes = DEFAULT_PRE_ALERT_MINUTES,
    notify_email,
    notify_push,
  } = req.body;

  task.reminders.push({
    message,
    remind_at,
    reason,
    pre_alert_minutes,
    pre_alert_at: computePreAlertAt(remind_at, pre_alert_minutes),
    notify_email,
    notify_push,
  });

  await task.save();
  const created = task.reminders[task.reminders.length - 1];

  return ApiResponse.created(res, { reminder: created }, "Reminder created");
});

export const updateReminder = asyncHandler(async (req, res) => {
  const task = await getOwnedTask(req.params.taskId, req.user._id);
  const reminder = task.reminders.id(req.params.reminderId);

  if (!reminder) throw ApiError.notFound("Reminder not found");
  if (reminder.is_sent && !req.body.remind_at) {
    throw ApiError.badRequest("Cannot modify an already-sent reminder (set a new remind_at to re-arm)");
  }

  const { message, remind_at, reason, pre_alert_minutes, notify_email, notify_push } = req.body;

  if (message !== undefined)  reminder.message = message;
  if (reason !== undefined)   reminder.reason = reason;
  if (notify_email !== undefined) reminder.notify_email = notify_email;
  if (notify_push !== undefined)  reminder.notify_push = notify_push;

  // Updating remind_at re-arms both alerts
  if (remind_at !== undefined) {
    reminder.remind_at       = new Date(remind_at);
    reminder.is_sent         = false;
    reminder.sent_at         = null;
    reminder.pre_alert_sent  = false;
    reminder.pre_alert_sent_at = null;
  }

  // Updating pre_alert_minutes recomputes pre_alert_at and re-arms pre-alert
  const newPreAlertMinutes = pre_alert_minutes !== undefined ? pre_alert_minutes : reminder.pre_alert_minutes;
  if (pre_alert_minutes !== undefined) {
    reminder.pre_alert_minutes = newPreAlertMinutes;
    reminder.pre_alert_sent    = false;
    reminder.pre_alert_sent_at = null;
  }

  // Always recompute pre_alert_at when either time field changes
  if (remind_at !== undefined || pre_alert_minutes !== undefined) {
    reminder.pre_alert_at = computePreAlertAt(reminder.remind_at, newPreAlertMinutes);
  }

  await task.save();
  return ApiResponse.ok(res, { reminder }, "Reminder updated");
});

export const deleteReminder = asyncHandler(async (req, res) => {
  const task = await getOwnedTask(req.params.taskId, req.user._id);
  const reminder = task.reminders.id(req.params.reminderId);

  if (!reminder) throw ApiError.notFound("Reminder not found");

  reminder.deleteOne();
  await task.save();

  return ApiResponse.ok(res, null, "Reminder deleted");
});

/**
 * GET /api/reminders/upcoming
 * Returns all pending reminders (including pre-alerts not yet fired)
 * for the current user across all tasks — sorted by next trigger time.
 */
export const listUpcomingReminders = asyncHandler(async (req, res) => {
  const now = new Date();

  const tasks = await Task.find({
    owner: req.user._id,
    status: { $ne: "deleted" },
    $or: [
      { reminders: { $elemMatch: { is_sent: false, remind_at: { $gte: now } } } },
      { reminders: { $elemMatch: { pre_alert_sent: false, pre_alert_at: { $gte: now } } } },
    ],
  }).select("title category reminders");

  const upcoming = [];

  for (const task of tasks) {
    for (const r of task.reminders) {
      const nextTrigger = r.pre_alert_at && !r.pre_alert_sent && r.pre_alert_at >= now
        ? r.pre_alert_at   // pre-alert fires first
        : (!r.is_sent && r.remind_at >= now ? r.remind_at : null);

      if (!nextTrigger) continue;

      upcoming.push({
        task_id:       task._id,
        task_title:    task.title,
        task_category: task.category,
        next_trigger:  nextTrigger,
        // Alert types that are still pending
        pending_alerts: {
          pre_alert: !!(r.pre_alert_at && !r.pre_alert_sent && r.pre_alert_at >= now),
          exact:     !r.is_sent && r.remind_at >= now,
        },
        reminder: r,
      });
    }
  }

  upcoming.sort((a, b) => new Date(a.next_trigger) - new Date(b.next_trigger));

  return ApiResponse.ok(res, { upcoming, total: upcoming.length });
});
