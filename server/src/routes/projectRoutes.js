import { Router } from "express";
import { protect } from "../middleware/auth.js";
import { createProject, deleteProject, listProjects, updateProject } from "../controllers/projectController.js";

const router = Router();
router.use(protect);
router.get("/", listProjects);
router.post("/", createProject);
router.put("/:id", updateProject);
router.delete("/:id", deleteProject);
export default router;
