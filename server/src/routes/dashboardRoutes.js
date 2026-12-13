import { Router } from "express";
import { protect } from "../middleware/auth.js";
import { getDashboard } from "../controllers/dashboardController.js";
import { asyncHandler } from "../middleware/errors.js";

const router = Router();
router.use(protect);
router.get("/", asyncHandler(getDashboard));
export default router;
