// ─── Task ───────────────────────────────────────────────────────────────────
export const TASK_CATEGORIES = Object.freeze(["daily", "workspace", "personal"]);

export const TASK_STATUSES = Object.freeze([
  "pending",
  "in_progress",
  "completed",
  "deleted",   // soft-delete
  "archived",
]);

export const TASK_PRIORITIES = Object.freeze(["low", "medium", "high", "urgent"]);

/** Numeric weight for DB-level priority sort (higher = more urgent) */
export const PRIORITY_RANK = Object.freeze({ low: 1, medium: 2, high: 3, urgent: 4 });

export const RECURRENCE_PATTERNS = Object.freeze([
  "daily",
  "weekdays",   // Mon–Fri
  "weekends",
  "weekly",
  "monthly",
]);

// Statuses that force order_index reset to null
export const ORDER_RESET_STATUSES = Object.freeze(["completed", "deleted", "archived"]);

// Allowed sort fields for task list queries
export const TASK_SORT_FIELDS = Object.freeze([
  "due_date",
  "priority_rank",
  "created_at",
  "updated_at",
  "order_index",
  "title",
]);

// ─── Subtask ─────────────────────────────────────────────────────────────────
export const SUBTASK_STATUSES = Object.freeze(["pending", "completed"]);

// ─── Reminder ────────────────────────────────────────────────────────────────
/** Semantic reason tags for reminders */
export const REMINDER_REASONS = Object.freeze([
  "general",
  "meeting",
  "deadline",
  "follow_up",
  "review",
  "custom",
]);

/** Default and max pre-alert window (minutes) */
export const DEFAULT_PRE_ALERT_MINUTES = 5;
export const MAX_PRE_ALERT_MINUTES = 1440; // 24 hours

// ─── Pagination ──────────────────────────────────────────────────────────────
export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

// ─── Cookies ─────────────────────────────────────────────────────────────────
export const REFRESH_COOKIE_NAME = "refresh_token";
export const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};
