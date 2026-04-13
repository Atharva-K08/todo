import { Router } from "express";
import {
  listSubtasks,
  createSubtask,
  updateSubtask,
  deleteSubtask,
  reorderSubtasks,
} from "../controllers/subtask.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  createSubtaskValidator,
  updateSubtaskValidator,
  reorderSubtasksValidator,
} from "../validators/task.validator.js";
import { validate } from "../middleware/validate.middleware.js";

// Mounted at /api/tasks/:taskId/subtasks
const router = Router({ mergeParams: true });

router.use(authenticate);

router.get("/", listSubtasks);
router.post("/", createSubtaskValidator, validate, createSubtask);
router.patch("/reorder", reorderSubtasksValidator, validate, reorderSubtasks);
router.patch("/:subtaskId", updateSubtaskValidator, validate, updateSubtask);
router.delete("/:subtaskId", deleteSubtask);

export default router;
