import { Router } from "express";
import {
  register,
  login,
  refreshTokens,
  logout,
  logoutAll,
  getMe,
  changePassword,
} from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import {
  registerValidator,
  loginValidator,
  changePasswordValidator,
} from "../validators/auth.validator.js";
import { validate } from "../middleware/validate.middleware.js";

const router = Router();

router.post("/register", registerValidator, validate, register);
router.post("/login", loginValidator, validate, login);
router.post("/refresh", refreshTokens);
router.post("/logout", authenticate, logout);
router.post("/logout-all", authenticate, logoutAll);
router.get("/me", authenticate, getMe);
router.patch("/change-password", authenticate, changePasswordValidator, validate, changePassword);

export default router;
