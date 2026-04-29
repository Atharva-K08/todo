import { body, query, param } from "express-validator";
import {
  TASK_CATEGORIES,
  TASK_STATUSES,
  TASK_PRIORITIES,
  RECURRENCE_PATTERNS,
  REMINDER_REASONS,
  TASK_SORT_FIELDS,
  MAX_PRE_ALERT_MINUTES,
} from "../config/constants.js";

// ─── Shared ───────────────────────────────────────────────────────────────────
const mongoId = (field) =>
  param(field).isMongoId().withMessage(`${field} must be a valid MongoDB ObjectId`);

// Accepts "pending" or "pending,in_progress"
const csvEnum = (field, allowed, location = query) =>
  location(field)
    .optional()
    .custom((val) => {
      const values = String(val).split(",").map((v) => v.trim());
      const invalid = values.filter((v) => !allowed.includes(v));
      if (invalid.length) throw new Error(`Invalid value(s): ${invalid.join(", ")}`);
      return true; // express-validator v7 requires explicit truthy return for success
    })
    .withMessage(`${field} must be one or more of: ${allowed.join(", ")}`);

// ─── Task ─────────────────────────────────────────────────────────────────────
export const createTaskValidator = [
  body("title")
    .trim()
    .notEmpty().withMessage("Title is required")
    .isLength({ max: 300 }).withMessage("Title too long"),

  body("category")
    .notEmpty().withMessage("Category is required")
    .isIn(TASK_CATEGORIES).withMessage(`Category must be one of: ${TASK_CATEGORIES.join(", ")}`),

  body("description")
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 5000 }).withMessage("Description too long"),

  body("priority")
    .optional()
    .isIn(TASK_PRIORITIES).withMessage(`Priority must be one of: ${TASK_PRIORITIES.join(", ")}`),

  body("due_date")
    .optional({ nullable: true })
    .isISO8601().withMessage("due_date must be a valid ISO 8601 date"),

  body("tags")
    .optional()
    .isArray().withMessage("tags must be an array")
    .custom((tags) => tags.every((t) => typeof t === "string"))
    .withMessage("Each tag must be a string"),

  body("is_recurring")
    .optional()
    .isBoolean().withMessage("is_recurring must be a boolean"),

  body("recurrence_pattern")
    .optional({ nullable: true })
    .isIn([...RECURRENCE_PATTERNS, null])
    .withMessage(`recurrence_pattern must be one of: ${RECURRENCE_PATTERNS.join(", ")}`),
];

export const updateTaskValidator = [
  mongoId("taskId"),
  body("title")
    .optional()
    .trim()
    .notEmpty().withMessage("Title cannot be empty")
    .isLength({ max: 300 }).withMessage("Title too long"),

  body("description")
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 5000 }).withMessage("Description too long"),

  body("priority")
    .optional()
    .isIn(TASK_PRIORITIES).withMessage(`Priority must be one of: ${TASK_PRIORITIES.join(", ")}`),

  body("due_date")
    .optional({ nullable: true })
    .isISO8601().withMessage("due_date must be a valid ISO 8601 date"),

  body("tags")
    .optional()
    .isArray().withMessage("tags must be an array"),

  body("is_recurring")
    .optional()
    .isBoolean(),

  body("recurrence_pattern")
    .optional({ nullable: true })
    .isIn([...RECURRENCE_PATTERNS, null]),
];

export const changeStatusValidator = [
  mongoId("taskId"),
  body("status")
    .notEmpty().withMessage("Status is required")
    .isIn(TASK_STATUSES).withMessage(`Status must be one of: ${TASK_STATUSES.join(", ")}`),
];

export const assignTaskValidator = [
  mongoId("taskId"),
  body("assigned_to")
    .notEmpty().withMessage("assigned_to is required")
    .isMongoId().withMessage("assigned_to must be a valid user ID"),
];

export const reorderTasksValidator = [
  body("items")
    .isArray({ min: 1 }).withMessage("items must be a non-empty array"),
  body("items.*.id")
    .notEmpty().isMongoId().withMessage("Each item.id must be a valid MongoDB ObjectId"),
  body("items.*.order_index")
    .notEmpty()
    .isInt({ min: 0 }).withMessage("Each item.order_index must be a non-negative integer"),
];

export const listTasksValidator = [
  // category / status / priority — each accepts comma-separated values
  query("category")
    .optional()
    .isIn(TASK_CATEGORIES).withMessage(`category must be one of: ${TASK_CATEGORIES.join(", ")}`),

  csvEnum("status", TASK_STATUSES),
  csvEnum("priority", TASK_PRIORITIES),

  query("tag").optional().isString(),
  query("search").optional().isString(),

  query("due_before")
    .optional()
    .isISO8601().withMessage("due_before must be a valid ISO 8601 date"),
  query("due_after")
    .optional()
    .isISO8601().withMessage("due_after must be a valid ISO 8601 date"),

  query("assigned_to_me")
    .optional()
    .isBoolean().withMessage("assigned_to_me must be true or false"),

  query("with_user")
    .optional()
    .isMongoId().withMessage("with_user must be a valid user ID"),

  // Sorting
  query("sort_by")
    .optional()
    .isIn(TASK_SORT_FIELDS).withMessage(`sort_by must be one of: ${TASK_SORT_FIELDS.join(", ")}`),
  query("sort_order")
    .optional()
    .isIn(["asc", "desc"]).withMessage("sort_order must be asc or desc"),

  // Pagination
  query("page")
    .optional()
    .isInt({ min: 1 }).withMessage("page must be a positive integer"),
  query("limit")
    .optional()
    .isInt({ min: 1, max: 100 }).withMessage("limit must be 1–100"),
];

// ─── Bulk status ──────────────────────────────────────────────────────────────
export const bulkStatusValidator = [
  body("ids")
    .isArray({ min: 1, max: 50 }).withMessage("ids must be an array of 1–50 task IDs"),
  body("ids.*")
    .isMongoId().withMessage("Each id must be a valid MongoDB ObjectId"),
  body("status")
    .notEmpty().withMessage("status is required")
    .isIn(TASK_STATUSES).withMessage(`status must be one of: ${TASK_STATUSES.join(", ")}`),
];

// ─── Duplicate ────────────────────────────────────────────────────────────────
export const duplicateTaskValidator = [
  mongoId("taskId"),
  body("title")
    .optional()
    .trim()
    .notEmpty()
    .isLength({ max: 300 }).withMessage("Title too long"),
];

// ─── Subtask ──────────────────────────────────────────────────────────────────
export const createSubtaskValidator = [
  mongoId("taskId"),
  body("title")
    .trim()
    .notEmpty().withMessage("Subtask title is required")
    .isLength({ max: 200 }).withMessage("Subtask title too long"),
];

export const updateSubtaskValidator = [
  mongoId("taskId"),
  mongoId("subtaskId"),
  body("title")
    .optional()
    .trim()
    .notEmpty()
    .isLength({ max: 200 }).withMessage("Subtask title too long"),
  body("status")
    .optional()
    .isIn(["pending", "completed"]).withMessage("status must be pending or completed"),
];

export const reorderSubtasksValidator = [
  mongoId("taskId"),
  body("items")
    .isArray({ min: 1 }).withMessage("items must be a non-empty array"),
  body("items.*.id")
    .notEmpty().isMongoId(),
  body("items.*.order_index")
    .notEmpty().isInt({ min: 0 }),
];

// ─── Remark ───────────────────────────────────────────────────────────────────
export const createRemarkValidator = [
  mongoId("taskId"),
  body("content")
    .trim()
    .notEmpty().withMessage("Remark content is required")
    .isLength({ max: 2000 }).withMessage("Remark too long"),
];

export const updateRemarkValidator = [
  mongoId("taskId"),
  mongoId("remarkId"),
  body("content")
    .trim()
    .notEmpty().withMessage("Content is required")
    .isLength({ max: 2000 }).withMessage("Remark too long"),
];

// ─── Reminder ─────────────────────────────────────────────────────────────────
export const createReminderValidator = [
  mongoId("taskId"),
  body("remind_at")
    .notEmpty().withMessage("remind_at is required")
    .isISO8601().withMessage("remind_at must be a valid ISO 8601 datetime")
    .custom((val) => new Date(val) > new Date()).withMessage("remind_at must be a future date"),

  body("message")
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 500 }).withMessage("Message too long"),

  body("reason")
    .optional()
    .isIn(REMINDER_REASONS).withMessage(`reason must be one of: ${REMINDER_REASONS.join(", ")}`),

  body("pre_alert_minutes")
    .optional()
    .isInt({ min: 0, max: MAX_PRE_ALERT_MINUTES })
    .withMessage(`pre_alert_minutes must be 0–${MAX_PRE_ALERT_MINUTES}`),

  body("notify_email")
    .optional()
    .isBoolean(),
  body("notify_push")
    .optional()
    .isBoolean(),
];

export const updateReminderValidator = [
  mongoId("taskId"),
  mongoId("reminderId"),
  body("remind_at")
    .optional()
    .isISO8601().withMessage("remind_at must be a valid ISO 8601 datetime")
    .custom((val) => new Date(val) > new Date()).withMessage("remind_at must be a future date"),

  body("message")
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 500 }),

  body("reason")
    .optional()
    .isIn(REMINDER_REASONS).withMessage(`reason must be one of: ${REMINDER_REASONS.join(", ")}`),

  body("pre_alert_minutes")
    .optional()
    .isInt({ min: 0, max: MAX_PRE_ALERT_MINUTES })
    .withMessage(`pre_alert_minutes must be 0–${MAX_PRE_ALERT_MINUTES}`),

  body("notify_email")
    .optional()
    .isBoolean(),
  body("notify_push")
    .optional()
    .isBoolean(),
];

// ─── User ─────────────────────────────────────────────────────────────────────
export const updateProfileValidator = [
  body("name")
    .optional()
    .trim()
    .isLength({ min: 2, max: 60 }).withMessage("Name must be 2–60 characters"),
  body("avatar")
    .optional({ nullable: true })
    .isURL().withMessage("avatar must be a valid URL"),
  body("timezone")
    .optional()
    .isString(),
  body("email_notifications")
    .optional()
    .isBoolean(),
];
