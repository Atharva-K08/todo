import { Router } from "express";
import {
  createTask,
  listTasks,
  getTask,
  updateTask,
  deleteTask,
  restoreTask,
  permanentDelete,
  duplicateTask,
  changeStatus,
  archiveTask,
  bulkStatus,
  assignTask,
  unassignTask,
  reorderTasks,
  listDeleted,
  listArchived,
  listOverdue,
  getStats,
} from "../controllers/task.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  createTaskValidator,
  updateTaskValidator,
  changeStatusValidator,
  assignTaskValidator,
  reorderTasksValidator,
  listTasksValidator,
  bulkStatusValidator,
  duplicateTaskValidator,
} from "../validators/task.validator.js";
import { validate } from "../middleware/validate.middleware.js";

const router = Router();
router.use(authenticate);

// ── Stats & special read-only lists (before :taskId) ──────────────────────────
router.get("/stats",    getStats);
router.get("/trash",    listDeleted);
router.get("/archived", listArchived);
router.get("/overdue",  listOverdue);

// ── Batch operations ───────────────────────────────────────────────────────────
router.patch("/reorder",      reorderTasksValidator, validate, reorderTasks);
router.patch("/bulk-status",  bulkStatusValidator,   validate, bulkStatus);

// ── Core CRUD ──────────────────────────────────────────────────────────────────
router.get("/",    listTasksValidator, validate, listTasks);
router.post("/",   createTaskValidator, validate, createTask);
router.get("/:taskId",    getTask);
router.patch("/:taskId",  updateTaskValidator, validate, updateTask);
router.delete("/:taskId", deleteTask);

// ── Lifecycle ──────────────────────────────────────────────────────────────────
router.patch("/:taskId/status",    changeStatusValidator, validate, changeStatus);
router.patch("/:taskId/archive",   archiveTask);
router.patch("/:taskId/restore",   restoreTask);
router.delete("/:taskId/permanent", permanentDelete);

// ── Duplicate ──────────────────────────────────────────────────────────────────
router.post("/:taskId/duplicate", duplicateTaskValidator, validate, duplicateTask);

// ── Assignment ─────────────────────────────────────────────────────────────────
router.patch("/:taskId/assign",   assignTaskValidator, validate, assignTask);
router.patch("/:taskId/unassign", unassignTask);

export default router;
