import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { generateTokenPair, verifyRefreshToken } from "../utils/jwt.utils.js";
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_OPTIONS } from "../config/constants.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function attachRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, REFRESH_COOKIE_OPTIONS);
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: REFRESH_COOKIE_OPTIONS.secure,
    sameSite: REFRESH_COOKIE_OPTIONS.sameSite,
  });
}

// ── Controllers ───────────────────────────────────────────────────────────────

export const register = asyncHandler(async (req, res) => {
  const { name, email, password, timezone } = req.body;

  const existing = await User.findOne({ email });
  if (existing) throw ApiError.conflict("Email already registered");

  const user = await User.create({ name, email, password, timezone });

  const { accessToken, refreshToken } = generateTokenPair(user);

  user.addRefreshToken(refreshToken);
  user.last_login_at = new Date();
  await user.save();

  attachRefreshCookie(res, refreshToken);

  return ApiResponse.created(res, {
    user: user.toPublicJSON(),
    access_token: accessToken,
    // Also returned in body so mobile clients (no cookie jar) can store it
    refresh_token: refreshToken,
  }, "Registration successful");
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select("+password +refresh_tokens");
  if (!user || !user.is_active) throw ApiError.unauthorized("Invalid credentials");

  const match = await user.comparePassword(password);
  if (!match) throw ApiError.unauthorized("Invalid credentials");

  const { accessToken, refreshToken } = generateTokenPair(user);

  user.addRefreshToken(refreshToken);
  user.last_login_at = new Date();
  await user.save();

  attachRefreshCookie(res, refreshToken);

  return ApiResponse.ok(res, {
    user: user.toPublicJSON(),
    access_token: accessToken,
    // Also returned in body so mobile clients (no cookie jar) can store it
    refresh_token: refreshToken,
  }, "Login successful");
});

export const refreshTokens = asyncHandler(async (req, res) => {
  // Accept token from httpOnly cookie (browser) OR request body (mobile/Dio)
  const incomingToken =
    req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refresh_token;
  if (!incomingToken) throw ApiError.unauthorized("No refresh token");

  let decoded;
  try {
    decoded = verifyRefreshToken(incomingToken);
  } catch {
    throw ApiError.unauthorized("Invalid or expired refresh token");
  }

  const user = await User.findById(decoded.id).select("+refresh_tokens");
  if (!user || !user.is_active) throw ApiError.unauthorized("User not found");

  // Token rotation: old token must be present (guards against replay)
  if (!user.refresh_tokens.includes(incomingToken)) {
    // Possible token theft — revoke all sessions
    user.refresh_tokens = [];
    await user.save();
    throw ApiError.unauthorized("Refresh token reuse detected — all sessions revoked");
  }

  user.removeRefreshToken(incomingToken);
  const { accessToken, refreshToken } = generateTokenPair(user);
  user.addRefreshToken(refreshToken);
  await user.save();

  attachRefreshCookie(res, refreshToken);

  return ApiResponse.ok(res, {
    access_token: accessToken,
    refresh_token: refreshToken, // mobile clients store this
  }, "Token refreshed");
});

export const logout = asyncHandler(async (req, res) => {
  const incomingToken =
    req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refresh_token;

  if (incomingToken && req.user) {
    const user = await User.findById(req.user._id).select("+refresh_tokens");
    if (user) {
      user.removeRefreshToken(incomingToken);
      await user.save();
    }
  }

  clearRefreshCookie(res);
  return ApiResponse.ok(res, null, "Logged out successfully");
});

export const logoutAll = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("+refresh_tokens");
  user.refresh_tokens = [];
  await user.save();

  clearRefreshCookie(res);
  return ApiResponse.ok(res, null, "All sessions revoked");
});

export const getMe = asyncHandler(async (req, res) => {
  return ApiResponse.ok(res, { user: req.user.toPublicJSON() });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { current_password, new_password } = req.body;

  const user = await User.findById(req.user._id).select("+password +refresh_tokens");
  const match = await user.comparePassword(current_password);
  if (!match) throw ApiError.badRequest("Current password is incorrect");

  user.password = new_password;
  // Revoke all other sessions on password change
  user.refresh_tokens = [];
  await user.save();

  clearRefreshCookie(res);

  return ApiResponse.ok(res, null, "Password changed. Please log in again.");
});
