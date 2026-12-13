import { Router } from "express";
import { login, register, getCurrentUser } from "../controllers/authController.js";
import { protect } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/errors.js";

const router = Router();
router.get("/me", protect, asyncHandler(getCurrentUser));
router.post("/register", asyncHandler(register));
router.post("/login", asyncHandler(login));
export default router;
