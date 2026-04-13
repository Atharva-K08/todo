import { validationResult } from "express-validator";
import { ApiError } from "../utils/ApiError.js";

/**
 * Collects express-validator errors and forwards them as a 422 ApiError.
 * Place this AFTER your validator chains in the route definition.
 */
export function validate(req, _res, next) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return next();

  const formatted = errors.array().map((e) => ({
    field: e.path || e.param,
    message: e.msg,
  }));

  console.error(
    `[validate] 422 ${req.method} ${req.originalUrl}`,
    JSON.stringify({ query: req.query, body: req.body, errors: formatted })
  );

  throw ApiError.unprocessable("Validation failed", formatted);
}
