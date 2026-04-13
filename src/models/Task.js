import mongoose from "mongoose";
import {
  TASK_CATEGORIES,
  TASK_STATUSES,
  TASK_PRIORITIES,
  PRIORITY_RANK,
  RECURRENCE_PATTERNS,
  SUBTASK_STATUSES,
  ORDER_RESET_STATUSES,
  REMINDER_REASONS,
  DEFAULT_PRE_ALERT_MINUTES,
  MAX_PRE_ALERT_MINUTES,
} from "../config/constants.js";

// ─── Sub-schemas ──────────────────────────────────────────────────────────────

const subtaskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Subtask title is required"],
      trim: true,
      maxlength: [200, "Subtask title too long"],
    },
    status: {
      type: String,
      enum: SUBTASK_STATUSES,
      default: "pending",
    },
    order_index: {
      type: Number,
      default: null,
    },
    completed_at: {
      type: Date,
      default: null,
    },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" }, _id: true }
);

const remarkSchema = new mongoose.Schema(
  {
    content: {
      type: String,
      required: [true, "Remark content is required"],
      trim: true,
      maxlength: [2000, "Remark too long"],
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    is_edited: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" }, _id: true }
);

const reminderSchema = new mongoose.Schema(
  {
    // ── Content ───────────────────────────────────────────────────────────────
    message: {
      type: String,
      trim: true,
      maxlength: [500, "Reminder message too long"],
      default: null,
    },
    // Semantic tag — tells WHY this reminder exists
    reason: {
      type: String,
      enum: {
        values: REMINDER_REASONS,
        message: `reason must be one of: ${REMINDER_REASONS.join(", ")}`,
      },
      default: "general",
    },

    // ── Exact-time alert ──────────────────────────────────────────────────────
    remind_at: {
      type: Date,
      required: [true, "remind_at is required"],
    },
    is_sent: {
      type: Boolean,
      default: false,
    },
    sent_at: {
      type: Date,
      default: null,
    },

    // ── Pre-alert (N minutes before remind_at) ────────────────────────────────
    pre_alert_minutes: {
      type: Number,
      default: DEFAULT_PRE_ALERT_MINUTES,
      min: [0, "pre_alert_minutes cannot be negative"],
      max: [MAX_PRE_ALERT_MINUTES, `pre_alert_minutes cannot exceed ${MAX_PRE_ALERT_MINUTES}`],
    },
    // Stored computed date: remind_at − pre_alert_minutes.  null when pre_alert_minutes = 0.
    pre_alert_at: {
      type: Date,
      default: null,
    },
    pre_alert_sent: {
      type: Boolean,
      default: false,
    },
    pre_alert_sent_at: {
      type: Date,
      default: null,
    },

    // ── Notification channels ─────────────────────────────────────────────────
    notify_email: {
      type: Boolean,
      default: true,
    },
    notify_push: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" }, _id: true }
);

// ─── Task Schema ──────────────────────────────────────────────────────────────

const taskSchema = new mongoose.Schema(
  {
    // ── Core ────────────────────────────────────────────────────────────────
    title: {
      type: String,
      required: [true, "Task title is required"],
      trim: true,
      minlength: [1, "Title cannot be empty"],
      maxlength: [300, "Title too long"],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [5000, "Description too long"],
      default: null,
    },
    category: {
      type: String,
      enum: {
        values: TASK_CATEGORIES,
        message: "Category must be one of: daily, workspace, personal",
      },
      required: [true, "Category is required"],
    },
    status: {
      type: String,
      enum: {
        values: TASK_STATUSES,
        message: `Status must be one of: ${TASK_STATUSES.join(", ")}`,
      },
      default: "pending",
    },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      default: "medium",
    },
    // Stored numeric weight for efficient DB-level sort (low=1 … urgent=4)
    priority_rank: {
      type: Number,
      default: PRIORITY_RANK["medium"],
      min: 1,
      max: 4,
    },

    // ── Ownership & Assignment ───────────────────────────────────────────────
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // Only relevant for workspace tasks
    assigned_to: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    assigned_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    assigned_at: {
      type: Date,
      default: null,
    },

    // ── Ordering (drag-and-drop) ─────────────────────────────────────────────
    // null means use created_at ordering; set when user explicitly reorders
    order_index: {
      type: Number,
      default: null,
    },

    // ── Dates ────────────────────────────────────────────────────────────────
    due_date: {
      type: Date,
      default: null,
    },
    completed_at: {
      type: Date,
      default: null,
    },
    archived_at: {
      type: Date,
      default: null,
    },
    deleted_at: {
      type: Date,
      default: null,
    },

    // ── Recurrence (daily category) ──────────────────────────────────────────
    is_recurring: {
      type: Boolean,
      default: false,
    },
    recurrence_pattern: {
      type: String,
      enum: [...RECURRENCE_PATTERNS, null],
      default: null,
    },
    // Original task this was generated from (for recurring children)
    parent_recurring_task: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Task",
      default: null,
    },
    // Last date a child was generated to avoid duplicates
    last_generated_date: {
      type: Date,
      default: null,
    },

    // ── Tags ─────────────────────────────────────────────────────────────────
    tags: {
      type: [String],
      default: [],
    },

    // ── Embedded sub-documents ───────────────────────────────────────────────
    subtasks: {
      type: [subtaskSchema],
      default: [],
    },
    remarks: {
      type: [remarkSchema],
      default: [],
    },
    reminders: {
      type: [reminderSchema],
      default: [],
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ─── Indexes ──────────────────────────────────────────────────────────────────

// Core query patterns
taskSchema.index({ owner: 1, category: 1, status: 1 });
taskSchema.index({ owner: 1, category: 1, status: 1, order_index: 1 });
taskSchema.index({ owner: 1, status: 1, priority_rank: -1 });
taskSchema.index({ owner: 1, category: 1, priority_rank: -1 });

// Assignment
taskSchema.index({ assigned_to: 1, status: 1 });
taskSchema.index({ assigned_to: 1, category: 1, status: 1 });

// Due-date queries (overdue, upcoming)
taskSchema.index({ owner: 1, due_date: 1, status: 1 });
taskSchema.index({ due_date: 1, status: 1 });

// Drag-and-drop ordering
taskSchema.index({ owner: 1, category: 1, order_index: 1 });

// Cron: reminder dispatcher — queries both alert types
taskSchema.index({ "reminders.remind_at": 1, "reminders.is_sent": 1 });
taskSchema.index({ "reminders.pre_alert_at": 1, "reminders.pre_alert_sent": 1 });

// Cron: recurring task generator
taskSchema.index({ is_recurring: 1, recurrence_pattern: 1, status: 1, last_generated_date: 1 });

// Full-text search
taskSchema.index({ title: "text", description: "text", tags: "text" });

// Trash & archive lists
taskSchema.index({ owner: 1, status: 1, deleted_at: -1 });
taskSchema.index({ owner: 1, status: 1, archived_at: -1 });

// Stats aggregation
taskSchema.index({ owner: 1, completed_at: 1 });

// ─── Virtuals ─────────────────────────────────────────────────────────────────
taskSchema.virtual("subtasks_total").get(function () {
  return this.subtasks.length;
});

taskSchema.virtual("subtasks_completed").get(function () {
  return this.subtasks.filter((s) => s.status === "completed").length;
});

taskSchema.virtual("completion_percentage").get(function () {
  if (!this.subtasks.length) return this.status === "completed" ? 100 : 0;
  return Math.round((this.subtasks_completed / this.subtasks_total) * 100);
});

taskSchema.virtual("is_overdue").get(function () {
  if (!this.due_date) return false;
  return (
    ["pending", "in_progress"].includes(this.status) &&
    this.due_date < new Date()
  );
});

// ─── Pre-save hook: lifecycle + computed fields ───────────────────────────────
taskSchema.pre("save", function (next) {
  // Keep priority_rank in sync with priority
  if (this.isModified("priority")) {
    this.priority_rank = PRIORITY_RANK[this.priority] ?? 2;
  }

  // Auto-set timestamps on status transitions
  if (this.isModified("status")) {
    const now = new Date();

    if (this.status === "completed" && !this.completed_at) {
      this.completed_at = now;
    }
    if (this.status === "archived" && !this.archived_at) {
      this.archived_at = now;
    }
    if (this.status === "deleted" && !this.deleted_at) {
      this.deleted_at = now;
    }

    // Reset order_index when task leaves active state
    if (ORDER_RESET_STATUSES.includes(this.status)) {
      this.order_index = null;
    }
  }

  // Recurrence only makes sense for daily category
  if (this.category !== "daily") {
    this.is_recurring = false;
    this.recurrence_pattern = null;
  }

  // Assignment only makes sense for workspace tasks
  if (this.category !== "workspace") {
    this.assigned_to = null;
    this.assigned_by = null;
    this.assigned_at = null;
  }

  next();
});

// ─── Static helpers ───────────────────────────────────────────────────────────

/** Max order_index currently in use for (owner, category) pair */
taskSchema.statics.getMaxOrderIndex = async function (owner, category) {
  const result = await this.findOne(
    { owner, category, status: { $nin: ORDER_RESET_STATUSES }, order_index: { $ne: null } },
    { order_index: 1 },
    { sort: { order_index: -1 } }
  );
  return result ? result.order_index : -1;
};

const Task = mongoose.model("Task", taskSchema);
export default Task;
