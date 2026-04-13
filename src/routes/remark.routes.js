import { Router } from "express";
import {
  listRemarks,
  createRemark,
  updateRemark,
  deleteRemark,
} from "../controllers/remark.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  createRemarkValidator,
  updateRemarkValidator,
} from "../validators/task.validator.js";
import { validate } from "../middleware/validate.middleware.js";

// Mounted at /api/tasks/:taskId/remarks
const router = Router({ mergeParams: true });

router.use(authenticate);

router.get("/", listRemarks);
router.post("/", createRemarkValidator, validate, createRemark);
router.patch("/:remarkId", updateRemarkValidator, validate, updateRemark);
router.delete("/:remarkId", deleteRemark);

export default router;
