import Task from "../models/Task.js";

export async function getDashboard(req, res) {
  const tasks = await Task.find({ createdBy: req.user._id });
  const total = tasks.length;
  const completed = tasks.filter((task) => task.status === "done").length;
  const inProgress = tasks.filter((task) => task.status === "in-progress").length;

  res.json({
    total,
    completed,
    inProgress,
    pending: total - completed,
    completionRate: total ? Math.round((completed / total) * 100) : 0
  });
}
