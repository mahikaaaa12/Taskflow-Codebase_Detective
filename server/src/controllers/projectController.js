import Project from "../models/Project.js";
import Task from "../models/Task.js";
import { accessibleProjectQuery, getProjectForUser } from "../middleware/authorization.js";
import { HttpError } from "../middleware/errors.js";
import { requireObjectId } from "../utils/objectId.js";

export async function listProjects(req, res) {
  const projects = await Project.find(accessibleProjectQuery(req.user))
    .populate("owner", "name email")
    .sort({ createdAt: -1 });
  res.json(projects);
}

export async function createProject(req, res) {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) throw new HttpError(400, "Request body must be an object");
  const { name, description } = req.body;
  if (typeof name !== "string" || !name.trim()) throw new HttpError(400, "Project name is required");
  if (description != null && typeof description !== "string") throw new HttpError(400, "Invalid project description");

  const project = await Project.create({ name: name.trim(), description, owner: req.user._id, members: [req.user._id] });
  res.status(201).json(project);
}

export async function updateProject(req, res) {
  requireObjectId(req.params.id, "project");
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) throw new HttpError(400, "Request body must be an object");
  const allowedFields = new Set(["name", "description"]);
  const fields = Object.keys(req.body);
  if (!fields.length || fields.some((field) => !allowedFields.has(field))) {
    throw new HttpError(400, "Request contains no updateable fields or includes protected fields");
  }

  const project = await getProjectForUser(req.params.id, req.user, { manager: true });
  if (Object.hasOwn(req.body, "name")) {
    if (typeof req.body.name !== "string" || !req.body.name.trim()) throw new HttpError(400, "Project name cannot be empty");
    project.name = req.body.name.trim();
  }
  if (Object.hasOwn(req.body, "description")) {
    if (typeof req.body.description !== "string") throw new HttpError(400, "Invalid project description");
    project.description = req.body.description;
  }
  await project.save();
  res.json(project);
}

export async function deleteProject(req, res) {
  const project = await getProjectForUser(req.params.id, req.user, { manager: true });
  const hasTasks = await Task.exists({ project: project._id });
  if (hasTasks) throw new HttpError(409, "Project has tasks and cannot be deleted");
  await Project.deleteOne({ _id: project._id });
  res.json({ message: "Project deleted" });
}
