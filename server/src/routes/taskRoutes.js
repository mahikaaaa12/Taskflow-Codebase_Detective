import { Router } from "express";
import { protect } from "../middleware/auth.js";
import { addComment, createTask, deleteTask, getComments, listTasks, updateTask } from "../controllers/taskController.js";

const router = Router();
router.use(protect);
router.get("/", listTasks);
router.post("/", createTask);
router.put("/:id", updateTask);
router.delete("/:id", deleteTask);
router.get("/:id/comments", getComments);
router.post("/:id/comments", addComment);
export default router;
