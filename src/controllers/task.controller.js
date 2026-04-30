import mongoose from "mongoose";
import Task from "../models/Task.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, buildPaginationMeta } from "../utils/pagination.js";
import { buildTaskFilter, buildTaskSort } from "../utils/queryBuilder.js";
import { ORDER_RESET_STATUSES, TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUSES } from "../config/constants.js";

// ── Internal helpers ──────────────────────────────────────────────────────────

const TASK_POPULATE = [
  { path: "owner",       select: "name email avatar" },
  { path: "assigned_to", select: "name email avatar" },
  { path: "assigned_by", select: "name email avatar" },
];

/**
 * Resolves a task, checks ownership/assignee access.
 * Returns { task, isOwner }.
 */
async function getOwnedTask(taskId, userId) {
  if (!mongoose.isValidObjectId(taskId)) throw ApiError.badRequest("Invalid task ID");

  const task = await Task.findOne({
    _id: taskId,
    status: { $ne: "deleted" },
  });

  if (!task) throw ApiError.notFound("Task not found");

  const isOwner    = task.owner.toString() === userId.toString();
  const isAssignee = task.assigned_to?.toString() === userId.toString();

  if (!isOwner && !isAssignee) throw ApiError.forbidden("Access denied");

  return { task, isOwner };
}

// ── CRUD ──────────────────────────────────────────────────────────────────────

export const createTask = asyncHandler(async (req, res) => {
  const {
    title, description, category, priority,
    due_date, tags, is_recurring, recurrence_pattern,
  } = req.body;

  const maxIdx = await Task.getMaxOrderIndex(req.user._id, category);

  const task = await Task.create({
    title,
    description,
    category,
    priority,
    due_date,
    tags,
    is_recurring,
    recurrence_pattern,
    owner: req.user._id,
    order_index: maxIdx + 1,
  });

  await task.populate(TASK_POPULATE);
  return ApiResponse.created(res, { task }, "Task created");
});

export const listTasks = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { sort_by, sort_order, search } = req.query;

  const filter = buildTaskFilter({ userId: req.user._id, ...req.query });
  const sort   = buildTaskSort(sort_by, sort_order, !!search);

  const projection = search ? { score: { $meta: "textScore" } } : {};

  const [tasks, total] = await Promise.all([
    Task.find(filter, projection)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate("owner", "name email avatar")
      .populate("assigned_to", "name email avatar")
      .lean({ virtuals: true }),
    Task.countDocuments(filter),
  ]);

  return ApiResponse.paginated(
    res,
    tasks,
    buildPaginationMeta({ total, page, limit }),
    "Tasks fetched"
  );
});

export const getTask = asyncHandler(async (req, res) => {
  const { task } = await getOwnedTask(req.params.taskId, req.user._id);

  await task.populate([
    { path: "owner",         select: "name email avatar" },
    { path: "assigned_to",   select: "name email avatar" },
    { path: "assigned_by",   select: "name email avatar" },
    { path: "remarks.author",select: "name email avatar" },
  ]);

  return ApiResponse.ok(res, { task });
});

export const updateTask = asyncHandler(async (req, res) => {
  const { task, isOwner } = await getOwnedTask(req.params.taskId, req.user._id);
  if (!isOwner) throw ApiError.forbidden("Only the owner can edit task details");

  const allowed = [
    "title", "description", "priority", "due_date",
    "tags", "is_recurring", "recurrence_pattern",
  ];
  for (const key of allowed) {
    if (req.body[key] !== undefined) task[key] = req.body[key];
  }

  await task.save();
  await task.populate(TASK_POPULATE);
  return ApiResponse.ok(res, { task }, "Task updated");
});

export const deleteTask = asyncHandler(async (req, res) => {
  const { task, isOwner } = await getOwnedTask(req.params.taskId, req.user._id);
  if (!isOwner) throw ApiError.forbidden("Only the owner can delete this task");

  task.status = "deleted";
  await task.save();

  return ApiResponse.ok(res, null, "Task moved to trash");
});

export const restoreTask = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.taskId)) throw ApiError.badRequest("Invalid task ID");

  const task = await Task.findOne({
    _id: req.params.taskId,
    owner: req.user._id,
    status: "deleted",
  });
  if (!task) throw ApiError.notFound("Deleted task not found");

  task.status      = "pending";
  task.deleted_at  = null;
  await task.save();
  await task.populate(TASK_POPULATE);
  return ApiResponse.ok(res, { task }, "Task restored");
});

export const permanentDelete = asyncHandler(async (req, res) => {
  const task = await Task.findOneAndDelete({
    _id: req.params.taskId,
    owner: req.user._id,
    status: "deleted",
  });
  if (!task) throw ApiError.notFound("Deleted task not found");

  return ApiResponse.noContent(res);
});

// ── Duplicate ─────────────────────────────────────────────────────────────────

export const duplicateTask = asyncHandler(async (req, res) => {
  const { task, isOwner } = await getOwnedTask(req.params.taskId, req.user._id);
  if (!isOwner) throw ApiError.forbidden("Only the owner can duplicate this task");

  const maxIdx = await Task.getMaxOrderIndex(req.user._id, task.category);

  const cloneData = {
    title:              req.body.title ?? `${task.title} (copy)`,
    description:        task.description,
    category:           task.category,
    priority:           task.priority,
    due_date:           task.due_date,
    tags:               [...task.tags],
    is_recurring:       task.is_recurring,
    recurrence_pattern: task.recurrence_pattern,
    owner:              req.user._id,
    order_index:        maxIdx + 1,
    // Clone subtasks (reset status)
    subtasks: task.subtasks.map((s) => ({
      title:       s.title,
      status:      "pending",
      order_index: s.order_index,
    })),
    // Do NOT clone remarks, reminders, assignment — intentional
  };

  const clone = await Task.create(cloneData);
  await clone.populate(TASK_POPULATE);
  return ApiResponse.created(res, { task: clone }, "Task duplicated");
});

// ── Status Lifecycle ──────────────────────────────────────────────────────────

export const changeStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  const { task, isOwner } = await getOwnedTask(req.params.taskId, req.user._id);

  const assigneeAllowed = ["completed", "in_progress", "pending"];
  if (!isOwner && !assigneeAllowed.includes(status)) {
    throw ApiError.forbidden("Assignees can only set status to: " + assigneeAllowed.join(", "));
  }

  task.status = status;
  await task.save();
  await task.populate(TASK_POPULATE);
  return ApiResponse.ok(res, { task }, `Task status changed to ${status}`);
});

export const archiveTask = asyncHandler(async (req, res) => {
  const { task, isOwner } = await getOwnedTask(req.params.taskId, req.user._id);
  if (!isOwner) throw ApiError.forbidden("Only the owner can archive this task");

  task.status = "archived";
  await task.save();
  await task.populate(TASK_POPULATE);
  return ApiResponse.ok(res, { task }, "Task archived");
});

// ── Bulk Status Update ────────────────────────────────────────────────────────

export const bulkStatus = asyncHandler(async (req, res) => {
  const { ids, status } = req.body;

  // Verify all tasks belong to the user and exist
  const tasks = await Task.find({
    _id:    { $in: ids },
    owner:  req.user._id,
    status: { $ne: "deleted" },
  }).select("_id");

  if (tasks.length !== ids.length) {
    throw ApiError.badRequest(
      "One or more task IDs are invalid or do not belong to you"
    );
  }

  const now  = new Date();
  const $set = { status };
  if (status === "completed") $set.completed_at = now;
  if (status === "archived")  $set.archived_at  = now;
  if (status === "deleted")   $set.deleted_at   = now;
  if (ORDER_RESET_STATUSES.includes(status)) $set.order_index = null;

  const result = await Task.updateMany(
    { _id: { $in: ids }, owner: req.user._id },
    { $set }
  );

  return ApiResponse.ok(res, { updated: result.modifiedCount }, `${result.modifiedCount} tasks updated`);
});

// ── Assignment ────────────────────────────────────────────────────────────────

export const assignTask = asyncHandler(async (req, res) => {
  const { assigned_to } = req.body;
  const { task, isOwner } = await getOwnedTask(req.params.taskId, req.user._id);

  if (!isOwner) throw ApiError.forbidden("Only the owner can assign this task");

  const assignee = await User.findById(assigned_to).select("_id is_active");
  if (!assignee || !assignee.is_active) throw ApiError.notFound("Assignee not found");

  task.assigned_to  = assignee._id;
  task.assigned_by  = req.user._id;
  task.assigned_at  = new Date();
  await task.save();
  await task.populate(TASK_POPULATE);
  return ApiResponse.ok(res, { task }, "Task assigned");
});

export const unassignTask = asyncHandler(async (req, res) => {
  const { task, isOwner } = await getOwnedTask(req.params.taskId, req.user._id);
  if (!isOwner) throw ApiError.forbidden("Only the owner can unassign this task");

  task.assigned_to  = null;
  task.assigned_by  = null;
  task.assigned_at  = null;
  await task.save();
  await task.populate(TASK_POPULATE);
  return ApiResponse.ok(res, { task }, "Task unassigned");
});

// ── Reordering ────────────────────────────────────────────────────────────────

export const reorderTasks = asyncHandler(async (req, res) => {
  const { items } = req.body;
  const ids = items.map((i) => i.id);

  const tasks = await Task.find({
    _id:    { $in: ids },
    owner:  req.user._id,
    status: { $nin: ORDER_RESET_STATUSES },
  }).select("_id");

  if (tasks.length !== ids.length) {
    throw ApiError.badRequest("One or more task IDs are invalid or do not belong to you");
  }

  const ops = items.map(({ id, order_index }) => ({
    updateOne: {
      filter: { _id: id, owner: req.user._id },
      update: { $set: { order_index } },
    },
  }));

  await Task.bulkWrite(ops);
  return ApiResponse.ok(res, null, "Tasks reordered");
});

// ── Special Lists ─────────────────────────────────────────────────────────────

export const listDeleted = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { owner: req.user._id, status: "deleted" };

  const [tasks, total] = await Promise.all([
    Task.find(filter).sort({ deleted_at: -1 }).skip(skip).limit(limit).lean(),
    Task.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, tasks, buildPaginationMeta({ total, page, limit }), "Deleted tasks");
});

export const listArchived = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { owner: req.user._id, status: "archived" };

  const [tasks, total] = await Promise.all([
    Task.find(filter).sort({ archived_at: -1 }).skip(skip).limit(limit).lean(),
    Task.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, tasks, buildPaginationMeta({ total, page, limit }), "Archived tasks");
});

export const listOverdue = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);

  const filter = buildTaskFilter({
    userId:      req.user._id,
    overdue_only: true,
    category:    req.query.category,
    priority:    req.query.priority,
  });

  const sort = { due_date: 1, priority_rank: -1 }; // soonest + most urgent first

  const [tasks, total] = await Promise.all([
    Task.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate("assigned_to", "name email avatar")
      .lean({ virtuals: true }),
    Task.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, tasks, buildPaginationMeta({ total, page, limit }), "Overdue tasks");
});

// ── Stats ─────────────────────────────────────────────────────────────────────

export const getStats = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const now    = new Date();

  // 7-day window for completion trend
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [byCategory, byPriority, completionTrend, overdue, dueIn24h] = await Promise.all([

    // ── Count by category × status ────────────────────────────────────────
    Task.aggregate([
      {
        $match: {
          $or: [{ owner: userId }, { assigned_to: userId }],
          status: { $ne: "deleted" },
        },
      },
      {
        $group: {
          _id:   { category: "$category", status: "$status" },
          count: { $sum: 1 },
        },
      },
    ]),

    // ── Count by priority (active tasks only) ─────────────────────────────
    Task.aggregate([
      {
        $match: {
          owner:  userId,
          status: { $in: ["pending", "in_progress"] },
        },
      },
      { $group: { _id: "$priority", count: { $sum: 1 } } },
    ]),

    // ── Completion trend: tasks completed per day for last 7 days ─────────
    Task.aggregate([
      {
        $match: {
          owner:        userId,
          status:       "completed",
          completed_at: { $gte: sevenDaysAgo },
        },
      },
      {
        $group: {
          _id:   { $dateToString: { format: "%Y-%m-%d", date: "$completed_at" } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),

    // ── Overdue count ─────────────────────────────────────────────────────
    Task.countDocuments({
      owner:    userId,
      status:   { $in: ["pending", "in_progress"] },
      due_date: { $lt: now },
    }),

    // ── Due in next 24 h ──────────────────────────────────────────────────
    Task.countDocuments({
      owner:    userId,
      status:   { $in: ["pending", "in_progress"] },
      due_date: { $gte: now, $lte: new Date(now.getTime() + 24 * 60 * 60 * 1000) },
    }),
  ]);

  // Reshape byCategory → { daily: { pending: N }, workspace: {...}, personal: {...} }
  const categoryMap = {};
  for (const { _id: { category, status }, count } of byCategory) {
    if (!categoryMap[category]) categoryMap[category] = {};
    categoryMap[category][status] = count;
  }

  // Ensure all categories + statuses are represented (zero-fill)
  for (const cat of TASK_CATEGORIES) {
    if (!categoryMap[cat]) categoryMap[cat] = {};
    for (const st of TASK_STATUSES.filter((s) => s !== "deleted")) {
      categoryMap[cat][st] = categoryMap[cat][st] ?? 0;
    }
  }

  // Reshape byPriority → { low: N, medium: N, high: N, urgent: N }
  const priorityMap = Object.fromEntries(TASK_PRIORITIES.map((p) => [p, 0]));
  for (const { _id: priority, count } of byPriority) {
    priorityMap[priority] = count;
  }

  // Completion trend: fill missing days with 0
  const trendMap = new Map(completionTrend.map((d) => [d._id, d.count]));
  const trend = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    trend.push({ date: key, completed: trendMap.get(key) ?? 0 });
  }

  return ApiResponse.ok(res, {
    by_category:       categoryMap,
    by_priority:       priorityMap,
    completion_trend:  trend,
    overdue,
    due_in_24h:        dueIn24h,
  });
});
