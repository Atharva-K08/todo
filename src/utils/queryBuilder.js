/**
 * Composable task query builder.
 * All filter/sort logic lives here so controllers stay thin.
 */
import { TASK_SORT_FIELDS } from "../config/constants.js";

// ─── Filter ───────────────────────────────────────────────────────────────────

/**
 * Builds a Mongoose filter object from sanitised query params.
 *
 * @param {Object} opts
 * @param {string}   opts.userId           - Required. ObjectId of the requesting user.
 * @param {string}   [opts.category]       - Single category value.
 * @param {string|string[]} [opts.status]  - Single value or comma-separated list.
 * @param {string|string[]} [opts.priority]- Single value or comma-separated list.
 * @param {string}   [opts.tag]            - Match tasks containing this tag.
 * @param {string}   [opts.search]         - Full-text search string.
 * @param {string}   [opts.due_before]     - ISO date — tasks due before (inclusive).
 * @param {string}   [opts.due_after]      - ISO date — tasks due after (inclusive).
 * @param {boolean}  [opts.assigned_to_me] - If true, restrict to tasks assigned to userId.
 * @param {boolean}  [opts.owned_only]     - If true, restrict to tasks owned by userId.
 * @param {string}   [opts.with_user]      - ObjectId string. Returns tasks shared between
 *                                           userId and with_user (both directions).
 * @param {boolean}  [opts.include_deleted]- If true, include soft-deleted tasks.
 * @param {boolean}  [opts.overdue_only]   - If true, only return overdue active tasks.
 * @returns {Object} Mongoose filter
 */
export function buildTaskFilter({
  userId,
  category,
  status,
  priority,
  tag,
  search,
  due_before,
  due_after,
  assigned_to_me,
  owned_only,
  with_user,
  include_deleted = false,
  overdue_only = false,
}) {
  const filter = {};

  // ── Visibility scope ─────────────────────────────────────────────────────
  if (with_user) {
    // Collaboration view: tasks where I assigned to them OR they assigned to me
    filter.$or = [
      { owner: userId,    assigned_to: with_user },
      { owner: with_user, assigned_to: userId    },
    ];
  } else if (assigned_to_me) {
    filter.assigned_to = userId;
  } else if (owned_only) {
    filter.owner = userId;
  } else {
    filter.$or = [{ owner: userId }, { assigned_to: userId }];
  }

  // ── Soft-delete guard ─────────────────────────────────────────────────────
  if (!include_deleted) {
    filter.status = { $ne: "deleted" };
  }

  // ── Category ──────────────────────────────────────────────────────────────
  if (category) {
    filter.category = category;
  }

  // ── Status (supports comma list: "pending,in_progress") ───────────────────
  if (status) {
    const values = _toArray(status);
    // Override the soft-delete guard only when the user explicitly asks for deleted
    if (values.length === 1) {
      filter.status = values[0];
    } else {
      filter.status = { $in: values };
    }
  }

  // ── Priority (supports comma list: "high,urgent") ─────────────────────────
  if (priority) {
    const values = _toArray(priority);
    filter.priority = values.length === 1 ? values[0] : { $in: values };
  }

  // ── Tag ───────────────────────────────────────────────────────────────────
  if (tag) {
    filter.tags = tag;
  }

  // ── Due-date range ────────────────────────────────────────────────────────
  if (due_before || due_after) {
    filter.due_date = {};
    if (due_before) filter.due_date.$lte = new Date(due_before);
    if (due_after)  filter.due_date.$gte = new Date(due_after);
  }

  // ── Overdue shortcut ──────────────────────────────────────────────────────
  if (overdue_only) {
    filter.status = { $in: ["pending", "in_progress"] };
    filter.due_date = { ...(filter.due_date || {}), $lt: new Date() };
  }

  // ── Full-text search ──────────────────────────────────────────────────────
  if (search && search.trim()) {
    filter.$text = { $search: search.trim() };
  }

  return filter;
}

// ─── Sort ─────────────────────────────────────────────────────────────────────

/**
 * Builds a Mongoose sort object.
 *
 * @param {string} sortBy    - Field name. Defaults to order_index.
 * @param {string} sortOrder - "asc" | "desc". Defaults to "asc" for order_index,
 *                             "desc" for everything else (most recent / most urgent first).
 * @param {boolean} hasSearch - If true, add text-score sort.
 * @returns {Object} Mongoose sort
 */
export function buildTaskSort(sortBy, sortOrder, hasSearch = false) {
  if (hasSearch) {
    return { score: { $meta: "textScore" } };
  }

  const field = TASK_SORT_FIELDS.includes(sortBy) ? sortBy : "order_index";

  // Default direction differs by field for UX-friendly defaults
  const defaultDesc = ["priority_rank", "created_at", "updated_at", "due_date"];
  const defaultDir = defaultDesc.includes(field) ? -1 : 1;
  const dir = sortOrder === "asc" ? 1 : sortOrder === "desc" ? -1 : defaultDir;

  const sort = { [field]: dir };

  // Always add secondary sort for stable pagination
  if (field !== "created_at") sort.created_at = -1;

  return sort;
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/** Accepts "pending,in_progress" or ["pending","in_progress"] → ["pending","in_progress"] */
function _toArray(value) {
  if (Array.isArray(value)) return value;
  return value.split(",").map((v) => v.trim()).filter(Boolean);
}
