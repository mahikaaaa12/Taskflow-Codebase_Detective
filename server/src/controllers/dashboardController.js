import Task from "../models/Task.js";
import Project from "../models/Project.js";
import { accessibleProjectQuery } from "../middleware/authorization.js";

export async function getDashboard(req, res) {
  const projectIds = await Project.find(accessibleProjectQuery(req.user)).distinct("_id");
  const [counts] = projectIds.length ? await Task.aggregate([
    { $match: { project: { $in: projectIds } } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        completed: { $sum: { $cond: [{ $eq: ["$status", "done"] }, 1, 0] } },
        inProgress: { $sum: { $cond: [{ $eq: ["$status", "in-progress"] }, 1, 0] } },
        pending: { $sum: { $cond: [{ $in: ["$status", ["todo", "in-progress"]] }, 1, 0] } }
      }
    }
  ]) : [];

  const total = counts?.total ?? 0;
  const completed = counts?.completed ?? 0;
  const inProgress = counts?.inProgress ?? 0;
  const pending = counts?.pending ?? 0;

  res.json({
    total,
    completed,
    inProgress,
    pending,
    completionRate: total ? Math.round((completed / total) * 100) : 0,
    projectCount: projectIds.length
  });
}
