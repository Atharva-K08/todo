import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, buildPaginationMeta } from "../utils/pagination.js";

export const getProfile = asyncHandler(async (req, res) => {
  return ApiResponse.ok(res, { user: req.user.toPublicJSON() });
});

/** List all active users (excluding self) — used by the Team/Collaboration tab. */
export const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);

  const filter = {
    _id:       { $ne: req.user._id },
    is_active: true,
  };

  const [users, total] = await Promise.all([
    User.find(filter)
      .select("name email avatar")
      .sort({ name: 1 })
      .skip(skip)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  return ApiResponse.paginated(
    res,
    users,
    buildPaginationMeta({ total, page, limit }),
    "Users fetched"
  );
});

export const updateProfile = asyncHandler(async (req, res) => {
  const allowed = ["name", "avatar", "timezone", "email_notifications"];
  const updates = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }

  if (!Object.keys(updates).length) {
    throw ApiError.badRequest("No updatable fields provided");
  }

  const user = await User.findByIdAndUpdate(req.user._id, updates, {
    new: true,
    runValidators: true,
  });

  return ApiResponse.ok(res, { user: user.toPublicJSON() }, "Profile updated");
});

/**
 * Search registered users by name or email — used in the assignment flow.
 * Returns only public-safe fields. Excludes the calling user.
 */
export const searchUsers = asyncHandler(async (req, res) => {
  const { q } = req.query;
  if (!q || q.trim().length < 2) {
    throw ApiError.badRequest("Query must be at least 2 characters");
  }

  const { page, limit, skip } = parsePagination(req.query);

  const filter = {
    _id: { $ne: req.user._id },
    is_active: true,
    $or: [
      { name: { $regex: q.trim(), $options: "i" } },
      { email: { $regex: q.trim(), $options: "i" } },
    ],
  };

  const [users, total] = await Promise.all([
    User.find(filter).select("name email avatar").skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  return ApiResponse.paginated(
    res,
    users,
    buildPaginationMeta({ total, page, limit }),
    "Users found"
  );
});

export const getUserById = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.userId).select("name email avatar");
  if (!user || !user.is_active) throw ApiError.notFound("User not found");
  return ApiResponse.ok(res, { user });
});

/** Admin only — deactivate a user account */
export const deactivateUser = asyncHandler(async (req, res) => {
  if (req.params.userId === req.user._id.toString()) {
    throw ApiError.badRequest("Cannot deactivate your own account via this endpoint");
  }

  const user = await User.findByIdAndUpdate(
    req.params.userId,
    { is_active: false },
    { new: true }
  );
  if (!user) throw ApiError.notFound("User not found");

  return ApiResponse.ok(res, null, "User deactivated");
});
