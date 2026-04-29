import { Router } from "express";
import {
  getProfile,
  updateProfile,
  searchUsers,
  listUsers,
  getUserById,
  deactivateUser,
} from "../controllers/user.controller.js";
import { authenticate, authorize } from "../middleware/auth.middleware.js";
import { updateProfileValidator } from "../validators/task.validator.js";
import { validate } from "../middleware/validate.middleware.js";

const router = Router();

// All routes require authentication
router.use(authenticate);

router.get("/",       listUsers);             // Team tab — list all users
router.get("/me",     getProfile);
router.patch("/me",   updateProfileValidator, validate, updateProfile);
router.get("/search", searchUsers);           // assignment flow — search by name/email
router.get("/:userId",           getUserById);
router.patch("/:userId/deactivate", authorize("admin"), deactivateUser);

export default router;
