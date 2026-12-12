import Task from "../models/Task.js";
import Comment from "../models/Comment.js";
import Project from "../models/Project.js";

export async function listTasks(req, res) {
  const filter = {};
  if (req.query.project) filter.project = req.query.project;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) filter.title = { $regex: req.query.search, $options: "i" };

  const tasks = await Task.find(filter)
    .populate("assignee", "name email")
    .populate("createdBy", "name email")
    .populate("project", "name")
    .sort({ createdAt: -1 });
  res.json(tasks);
}

export async function createTask(req, res) {
  const { title, description, project, assignee, priority, dueDate } = req.body;
  if (!title || !project) return res.status(400).json({ message: "Title and project are required" });
  const task = await Task.create({ title, description, project, assignee, priority, dueDate, createdBy: req.user._id });
  res.status(201).json(task);
}

export async function updateTask(req, res) {
  const task = await Task.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!task) return res.status(404).json({ message: "Task not found" });
  res.json(task);
}

export async function deleteTask(req, res) {
  const task = await Task.findByIdAndDelete(req.params.id);
  if (!task) return res.status(404).json({ message: "Task not found" });
  await Comment.deleteMany({ task: task._id });
  res.json({ message: "Task deleted" });
}

export async function addComment(req, res) {
  const { body } = req.body;
  if (!body?.trim()) return res.status(400).json({ message: "Comment cannot be empty" });
  const comment = await Comment.create({ task: req.params.id, author: req.user._id, body });
  res.status(201).json(comment);
}

export async function getComments(req, res) {
  const comments = await Comment.find({ task: req.params.id })
    .populate("author", "name")
    .sort({ createdAt: 1 });
  res.json(comments);
}
