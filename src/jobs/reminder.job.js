/**
 * Reminder dispatcher — runs every minute.
 *
 * For each task with active reminders it fires TWO separate alert types:
 *
 *  1. PRE-ALERT  — sent when pre_alert_at <= now (N minutes before remind_at)
 *                  Subject line includes "N min warning"
 *
 *  2. EXACT-TIME — sent when remind_at <= now
 *                  Subject line is the standard reminder notification
 *
 * Each alert is idempotent (guarded by is_sent / pre_alert_sent flags).
 * The cron queries both alert types independently so neither blocks the other.
 */
import cron from "node-cron";
import Task from "../models/Task.js";
import User from "../models/User.js";
import { sendReminderEmail, sendPreAlertEmail } from "../utils/mailer.js";
import { logger } from "../utils/logger.js";

let isRunning = false;

async function dispatchReminders() {
  if (isRunning) return; // prevent overlap on slow runs
  isRunning = true;

  try {
    const now = new Date();

    // ── Fetch tasks that have at least one alert due ───────────────────────
    // Two independent $elemMatch conditions joined with $or so we capture
    // tasks that are ONLY due for a pre-alert (exact-time not yet reached).
    const tasks = await Task.find({
      status: { $nin: ["deleted", "archived"] },
      $or: [
        // Exact-time alerts due
        {
          reminders: {
            $elemMatch: { is_sent: false, remind_at: { $lte: now } },
          },
        },
        // Pre-alerts due  (pre_alert_at is stored as a concrete Date)
        {
          reminders: {
            $elemMatch: {
              pre_alert_sent: false,
              pre_alert_at:   { $lte: now, $ne: null },
            },
          },
        },
      ],
    }).select("_id title category owner reminders");

    if (!tasks.length) return;

    // ── Pre-load task owners (for email) ──────────────────────────────────
    const ownerIds = [...new Set(tasks.map((t) => t.owner.toString()))];
    const owners = await User.find({
      _id:                 { $in: ownerIds },
      email_notifications: true,
      is_active:           true,
    }).select("_id email name");

    const ownerMap = new Map(owners.map((u) => [u._id.toString(), u]));

    let preAlertsFired = 0;
    let exactFired = 0;

    for (const task of tasks) {
      let modified = false;
      const owner = ownerMap.get(task.owner.toString());

      for (const reminder of task.reminders) {
        // ── 1. Pre-alert ─────────────────────────────────────────────────
        if (
          !reminder.pre_alert_sent &&
          reminder.pre_alert_at &&
          reminder.pre_alert_at <= now
        ) {
          reminder.pre_alert_sent    = true;
          reminder.pre_alert_sent_at = now;
          modified = true;
          preAlertsFired++;

          if (reminder.notify_email && owner) {
            await sendPreAlertEmail({
              to:            owner.email,
              taskTitle:     task.title,
              taskCategory:  task.category,
              message:       reminder.message,
              reason:        reminder.reason,
              remindAt:      reminder.remind_at,
              minutesBefore: reminder.pre_alert_minutes,
            });
          }
        }

        // ── 2. Exact-time alert ───────────────────────────────────────────
        if (!reminder.is_sent && reminder.remind_at <= now) {
          reminder.is_sent   = true;
          reminder.sent_at   = now;
          modified = true;
          exactFired++;

          if (reminder.notify_email && owner) {
            await sendReminderEmail({
              to:           owner.email,
              taskTitle:    task.title,
              taskCategory: task.category,
              message:      reminder.message,
              reason:       reminder.reason,
              remindAt:     reminder.remind_at,
            });
          }
        }
      }

      if (modified) await task.save();
    }

    if (preAlertsFired + exactFired > 0) {
      logger.info(
        `[ReminderJob] pre-alerts: ${preAlertsFired}, exact: ${exactFired} (${tasks.length} tasks checked)`
      );
    }
  } catch (err) {
    logger.error(`[ReminderJob] Error: ${err.message}`, { stack: err.stack });
  } finally {
    isRunning = false;
  }
}

export function startReminderJob() {
  cron.schedule("* * * * *", dispatchReminders, { name: "reminder-dispatcher" });
  logger.info("[ReminderJob] Started — running every minute (pre-alert + exact-time)");
}
