import mongoose from "mongoose";
import Task from "../models/Task.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

async function getAccessibleTask(taskId, userId) {
  if (!mongoose.isValidObjectId(taskId)) throw ApiError.badRequest("Invalid task ID");

  const task = await Task.findOne({
    _id: taskId,
    status: { $ne: "deleted" },
    $or: [{ owner: userId }, { assigned_to: userId }],
  });

  if (!task) throw ApiError.notFound("Task not found or access denied");
  return task;
}

function getSubtask(task, subtaskId) {
  const subtask = task.subtasks.id(subtaskId);
  if (!subtask) throw ApiError.notFound("Subtask not found");
  return subtask;
}

// ── Controllers ───────────────────────────────────────────────────────────────

export const listSubtasks = asyncHandler(async (req, res) => {
  const task = await getAccessibleTask(req.params.taskId, req.user._id);

  // Sort by order_index (nulls last), then created_at
  const subtasks = [...task.subtasks].sort((a, b) => {
    if (a.order_index === null && b.order_index === null) {
      return new Date(a.created_at) - new Date(b.created_at);
    }
    if (a.order_index === null) return 1;
    if (b.order_index === null) return -1;
    return a.order_index - b.order_index;
  });

  return ApiResponse.ok(res, { subtasks, total: subtasks.length });
});

export const createSubtask = asyncHandler(async (req, res) => {
  const task = await getAccessibleTask(req.params.taskId, req.user._id);

  // order_index = max existing + 1
  const maxIdx = task.subtasks.reduce((max, s) => {
    return s.order_index !== null && s.order_index > max ? s.order_index : max;
  }, -1);

  task.subtasks.push({
    title: req.body.title,
    order_index: maxIdx + 1,
  });

  await task.save();
  const created = task.subtasks[task.subtasks.length - 1];

  return ApiResponse.created(res, { subtask: created }, "Subtask created");
});

export const updateSubtask = asyncHandler(async (req, res) => {
  const task = await getAccessibleTask(req.params.taskId, req.user._id);
  const subtask = getSubtask(task, req.params.subtaskId);

  if (req.body.title !== undefined) subtask.title = req.body.title;
  if (req.body.status !== undefined) {
    subtask.status = req.body.status;
    subtask.completed_at = req.body.status === "completed" ? new Date() : null;
  }

  await task.save();
  return ApiResponse.ok(res, { subtask }, "Subtask updated");
});

export const deleteSubtask = asyncHandler(async (req, res) => {
  const task = await getAccessibleTask(req.params.taskId, req.user._id);
  const subtask = getSubtask(task, req.params.subtaskId);

  subtask.deleteOne();
  await task.save();

  return ApiResponse.ok(res, null, "Subtask deleted");
});

export const reorderSubtasks = asyncHandler(async (req, res) => {
  const { items } = req.body;
  const task = await getAccessibleTask(req.params.taskId, req.user._id);

  for (const { id, order_index } of items) {
    const subtask = task.subtasks.id(id);
    if (!subtask) throw ApiError.badRequest(`Subtask ${id} not found in this task`);
    subtask.order_index = order_index;
  }

  await task.save();
  return ApiResponse.ok(res, null, "Subtasks reordered");
});
