import mongoose from "mongoose";
import Task from "../models/Task.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, buildPaginationMeta } from "../utils/pagination.js";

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

// ── Controllers ───────────────────────────────────────────────────────────────

export const listRemarks = asyncHandler(async (req, res) => {
  const task = await getAccessibleTask(req.params.taskId, req.user._id);
  const { page, limit, skip } = parsePagination(req.query);

  // Remarks are chronological
  const total = task.remarks.length;
  const remarks = task.remarks
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .slice(skip, skip + limit);

  // Populate author info in-memory (already embedded ObjectId refs)
  await task.populate("remarks.author", "name email avatar");

  const populatedRemarks = task.remarks
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .slice(skip, skip + limit);

  return ApiResponse.paginated(
    res,
    populatedRemarks,
    buildPaginationMeta({ total, page, limit }),
    "Remarks fetched"
  );
});

export const createRemark = asyncHandler(async (req, res) => {
  const task = await getAccessibleTask(req.params.taskId, req.user._id);

  task.remarks.push({
    content: req.body.content,
    author: req.user._id,
  });

  await task.save();
  const created = task.remarks[task.remarks.length - 1];

  // Populate the author for the response
  await task.populate("remarks.author", "name email avatar");
  const populated = task.remarks.id(created._id);

  return ApiResponse.created(res, { remark: populated }, "Remark added");
});

export const updateRemark = asyncHandler(async (req, res) => {
  const task = await getAccessibleTask(req.params.taskId, req.user._id);
  const remark = task.remarks.id(req.params.remarkId);

  if (!remark) throw ApiError.notFound("Remark not found");

  // Only the author of the remark can edit it
  if (remark.author.toString() !== req.user._id.toString()) {
    throw ApiError.forbidden("You can only edit your own remarks");
  }

  remark.content = req.body.content;
  remark.is_edited = true;
  await task.save();

  await task.populate("remarks.author", "name email avatar");
  const populated = task.remarks.id(remark._id);

  return ApiResponse.ok(res, { remark: populated }, "Remark updated");
});

export const deleteRemark = asyncHandler(async (req, res) => {
  const task = await getAccessibleTask(req.params.taskId, req.user._id);
  const remark = task.remarks.id(req.params.remarkId);

  if (!remark) throw ApiError.notFound("Remark not found");

  // Author OR task owner can delete a remark
  const isAuthor = remark.author.toString() === req.user._id.toString();
  const isOwner = task.owner.toString() === req.user._id.toString();

  if (!isAuthor && !isOwner) {
    throw ApiError.forbidden("Only the remark author or task owner can delete this remark");
  }

  remark.deleteOne();
  await task.save();

  return ApiResponse.ok(res, null, "Remark deleted");
});
