import Project from "../models/Project.js";
import User from "../models/User.js";
import { HttpError } from "./errors.js";
import { requireObjectId } from "../utils/objectId.js";

export function isAdmin(user) {
  return user?.role === "admin";
}

function sameId(left, right) {
  return left != null && right != null && String(left).toLowerCase() === String(right).toLowerCase();
}

export function canAccessProject(project, user) {
  return isAdmin(user) || sameId(project.owner, user?._id) ||
    project.members?.some((memberId) => sameId(memberId, user?._id)) === true;
}

export function canManageProject(project, user) {
  return isAdmin(user) || sameId(project.owner, user?._id);
}

export function accessibleProjectQuery(user) {
  if (isAdmin(user)) return {};
  return { $or: [{ owner: user._id }, { members: user._id }] };
}

export async function getProjectForUser(projectId, user, { manager = false } = {}) {
  requireObjectId(projectId, "project");
  const project = await Project.findById(projectId);
  if (!project) throw new HttpError(404, "Project not found");
  const allowed = manager ? canManageProject(project, user) : canAccessProject(project, user);
  if (!allowed) throw new HttpError(403, manager ? "Project management permission required" : "Project access denied");
  return project;
}

export async function authorizeTaskProject(task, user) {
  return getProjectForUser(task.project, user);
}

export async function validateAssignee(project, assigneeId, { allowEmpty = true } = {}) {
  if (assigneeId == null || assigneeId === "") {
    if (allowEmpty) return null;
    throw new HttpError(400, "Assignee is required");
  }
  requireObjectId(assigneeId, "assignee");
  if (!await User.exists({ _id: assigneeId })) throw new HttpError(404, "Assignee not found");
  const isProjectMember = sameId(project.owner, assigneeId) ||
    project.members?.some((memberId) => sameId(memberId, assigneeId)) === true;
  if (!isProjectMember) throw new HttpError(400, "Assignee must belong to the selected project");
  return assigneeId;
}
