import nodemailer from "nodemailer";
import { ENV } from "../config/env.js";
import { logger } from "./logger.js";

let transporter = null;

function getTransporter() {
  if (!transporter) {
    if (!ENV.SMTP_HOST || !ENV.SMTP_USER) {
      logger.warn("SMTP not configured — email notifications disabled");
      return null;
    }
    transporter = nodemailer.createTransport({
      host: ENV.SMTP_HOST,
      port: ENV.SMTP_PORT,
      secure: ENV.SMTP_PORT === 465,
      auth: { user: ENV.SMTP_USER, pass: ENV.SMTP_PASS },
    });
  }
  return transporter;
}

// ── Email templates ───────────────────────────────────────────────────────────

function reasonLabel(reason) {
  const labels = {
    general:   "Reminder",
    meeting:   "Meeting Reminder",
    deadline:  "Deadline Alert",
    follow_up: "Follow-up Reminder",
    review:    "Review Reminder",
    custom:    "Custom Reminder",
  };
  return labels[reason] || "Reminder";
}

function formatDate(date) {
  return new Date(date).toLocaleString("en-US", {
    weekday: "short", year: "numeric", month: "short",
    day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function preAlertHtml({ taskTitle, taskCategory, message, reason, remindAt, minutesBefore }) {
  return `
    <div style="font-family:sans-serif;max-width:480px;margin:auto;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden">
      <div style="background:#f59e0b;padding:16px 20px">
        <p style="margin:0;color:#fff;font-size:12px;text-transform:uppercase;letter-spacing:1px">
          ⏰ ${reasonLabel(reason)} — ${minutesBefore} min warning
        </p>
      </div>
      <div style="padding:20px">
        <h2 style="margin:0 0 8px;color:#1a202c">${taskTitle}</h2>
        <p style="margin:0 0 4px;color:#718096;font-size:13px">Category: <strong>${taskCategory}</strong></p>
        ${message ? `<p style="margin:8px 0;color:#4a5568">${message}</p>` : ""}
        <div style="margin-top:16px;padding:12px;background:#fffbeb;border-radius:6px">
          <p style="margin:0;color:#92400e;font-size:13px">
            🕐 Scheduled for: <strong>${formatDate(remindAt)}</strong>
          </p>
        </div>
      </div>
    </div>`;
}

function exactTimeHtml({ taskTitle, taskCategory, message, reason, remindAt }) {
  return `
    <div style="font-family:sans-serif;max-width:480px;margin:auto;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden">
      <div style="background:#3b82f6;padding:16px 20px">
        <p style="margin:0;color:#fff;font-size:12px;text-transform:uppercase;letter-spacing:1px">
          🔔 ${reasonLabel(reason)}
        </p>
      </div>
      <div style="padding:20px">
        <h2 style="margin:0 0 8px;color:#1a202c">${taskTitle}</h2>
        <p style="margin:0 0 4px;color:#718096;font-size:13px">Category: <strong>${taskCategory}</strong></p>
        ${message ? `<p style="margin:8px 0;color:#4a5568">${message}</p>` : ""}
        <div style="margin-top:16px;padding:12px;background:#eff6ff;border-radius:6px">
          <p style="margin:0;color:#1e40af;font-size:13px">
            ✅ This reminder fired at: <strong>${formatDate(remindAt)}</strong>
          </p>
        </div>
      </div>
    </div>`;
}

// ── Public send functions ─────────────────────────────────────────────────────

/**
 * Sends the pre-alert email (N minutes before remind_at).
 */
export async function sendPreAlertEmail({ to, taskTitle, taskCategory, message, reason, remindAt, minutesBefore }) {
  const t = getTransporter();
  if (!t) return;

  try {
    await t.sendMail({
      from: ENV.EMAIL_FROM,
      to,
      subject: `⏰ ${minutesBefore}min warning — ${taskTitle}`,
      html: preAlertHtml({ taskTitle, taskCategory, message, reason, remindAt, minutesBefore }),
    });
    logger.info(`[Mailer] Pre-alert email sent to ${to} for: ${taskTitle}`);
  } catch (err) {
    logger.error(`[Mailer] Pre-alert email failed: ${err.message}`);
  }
}

/**
 * Sends the exact-time reminder email.
 */
export async function sendReminderEmail({ to, taskTitle, taskCategory, message, reason, remindAt }) {
  const t = getTransporter();
  if (!t) return;

  try {
    await t.sendMail({
      from: ENV.EMAIL_FROM,
      to,
      subject: `🔔 ${reasonLabel(reason)}: ${taskTitle}`,
      html: exactTimeHtml({ taskTitle, taskCategory, message, reason, remindAt }),
    });
    logger.info(`[Mailer] Reminder email sent to ${to} for: ${taskTitle}`);
  } catch (err) {
    logger.error(`[Mailer] Reminder email failed: ${err.message}`);
  }
}
