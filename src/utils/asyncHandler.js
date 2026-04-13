/**
 * Wraps an async Express route handler so that any thrown errors
 * are forwarded to the next() error middleware instead of crashing.
 */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
