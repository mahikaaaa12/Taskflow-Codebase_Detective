import Task from "../models/Task.js";
import Comment from "../models/Comment.js";
import Project from "../models/Project.js";
import {
  accessibleProjectQuery,
  authorizeTaskProject,
  canManageProject,
  getProjectForUser,
  isAdmin,
  validateAssignee
} from "../middleware/authorization.js";
import { HttpError } from "../middleware/errors.js";
import { requireObjectId } from "../utils/objectId.js";
import { escapeRegex, parseSearchQuery } from "../utils/taskSearch.js";

const TASK_STATUSES = new Set(["todo", "in-progress", "done"]);
const TASK_PRIORITIES = new Set(["low", "medium", "high"]);
const UPDATEABLE_TASK_FIELDS = new Set(["title", "description", "status", "priority", "assignee", "dueDate", "project"]);

async function findTask(taskId) {
  requireObjectId(taskId, "task");
  const task = await Task.findById(taskId);
  if (!task) throw new HttpError(404, "Task not found");
  return task;
}

function assertBodyObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Request body must be an object");
}

export async function listTasks(req, res) {
  const filter = {};
  const search = parseSearchQuery(req.query.search);

  const projectIds = await Project.find(accessibleProjectQuery(req.user)).distinct("_id");

  if (req.query.project) {
    requireObjectId(req.query.project, "project");
    if (!isAdmin(req.user) && !projectIds.some((id) => String(id).toLowerCase() === req.query.project.toLowerCase())) {
      throw new HttpError(403, "Project access denied");
    }
    if (isAdmin(req.user)) await getProjectForUser(req.query.project, req.user);
    filter.project = req.query.project;
  } else {
    filter.project = { $in: projectIds };
  }

  if (req.query.status) {
    if (!TASK_STATUSES.has(req.query.status)) throw new HttpError(400, "Invalid task status");
    filter.status = req.query.status;
  }
  if (search) filter.title = { $regex: escapeRegex(search), $options: "i" };

  const tasks = await Task.find(filter)
    .populate("assignee", "name email")
    .populate("createdBy", "name email")
    .populate("project", "name")
    .sort({ createdAt: -1 });
  res.json(tasks);
}

export async function createTask(req, res) {
  assertBodyObject(req.body);
  const { title, description, project: projectId, assignee, priority, dueDate } = req.body;
  if (typeof title !== "string" || !title.trim() || !projectId) throw new HttpError(400, "Title and project are required");
  const project = await getProjectForUser(projectId, req.user);
  if (description != null && typeof description !== "string") throw new HttpError(400, "Invalid task description");
  if (priority != null && !TASK_PRIORITIES.has(priority)) throw new HttpError(400, "Invalid task priority");
  const validAssignee = await validateAssignee(project, assignee);
  const parsedDueDate = dueDate == null || dueDate === "" ? undefined : new Date(dueDate);
  if (parsedDueDate && Number.isNaN(parsedDueDate.getTime())) throw new HttpError(400, "Invalid due date");

  const task = await Task.create({
    title: title.trim(), description, project: project._id, assignee: validAssignee,
    priority, dueDate: parsedDueDate, createdBy: req.user._id
  });
  res.status(201).json(task);
}

export async function updateTask(req, res) {
  assertBodyObject(req.body);
  const fields = Object.keys(req.body);
  if (!fields.length || fields.some((field) => !UPDATEABLE_TASK_FIELDS.has(field))) {
    throw new HttpError(400, "Request contains no updateable fields or includes protected fields");
  }

  const task = await findTask(req.params.id);
  const currentProject = await authorizeTaskProject(task, req.user);
  const destinationProject = Object.hasOwn(req.body, "project")
    ? await getProjectForUser(req.body.project, req.user)
    : currentProject;
  const updates = {};

  if (Object.hasOwn(req.body, "title")) {
    if (typeof req.body.title !== "string" || !req.body.title.trim()) throw new HttpError(400, "Task title cannot be empty");
    updates.title = req.body.title.trim();
  }
  if (Object.hasOwn(req.body, "description")) {
    if (typeof req.body.description !== "string") throw new HttpError(400, "Invalid task description");
    updates.description = req.body.description;
  }
  if (Object.hasOwn(req.body, "status")) {
    if (!TASK_STATUSES.has(req.body.status)) throw new HttpError(400, "Invalid task status");
    updates.status = req.body.status;
  }
  if (Object.hasOwn(req.body, "priority")) {
    if (!TASK_PRIORITIES.has(req.body.priority)) throw new HttpError(400, "Invalid task priority");
    updates.priority = req.body.priority;
  }
  if (Object.hasOwn(req.body, "dueDate")) {
    if (req.body.dueDate == null || req.body.dueDate === "") updates.dueDate = undefined;
    else {
      const parsed = new Date(req.body.dueDate);
      if (Number.isNaN(parsed.getTime())) throw new HttpError(400, "Invalid due date");
      updates.dueDate = parsed;
    }
  }
  if (Object.hasOwn(req.body, "project")) updates.project = destinationProject._id;
  if (Object.hasOwn(req.body, "assignee")) {
    updates.assignee = await validateAssignee(destinationProject, req.body.assignee);
  } else if (Object.hasOwn(req.body, "project") && task.assignee) {
    // Moving a task must not retain an assignee who lacks membership in the destination.
    updates.assignee = await validateAssignee(destinationProject, task.assignee);
  }

  Object.assign(task, updates);
  await task.save();
  res.json(task);
}

export async function deleteTask(req, res) {
  const task = await findTask(req.params.id);
  const project = await authorizeTaskProject(task, req.user);
  const mayDelete = isAdmin(req.user) || canManageProject(project, req.user) || String(task.createdBy) === String(req.user._id);
  if (!mayDelete) throw new HttpError(403, "Task deletion permission required");

  await Task.deleteOne({ _id: task._id });
  await Comment.deleteMany({ task: task._id });
  res.json({ message: "Task deleted" });
}

export async function addComment(req, res) {
  assertBodyObject(req.body);
  if (typeof req.body.body !== "string" || !req.body.body.trim()) throw new HttpError(400, "Comment cannot be empty");
  const task = await findTask(req.params.id);
  await authorizeTaskProject(task, req.user);
  const comment = await Comment.create({ task: task._id, author: req.user._id, body: req.body.body.trim() });
  res.status(201).json(comment);
}

export async function getComments(req, res) {
  const task = await findTask(req.params.id);
  await authorizeTaskProject(task, req.user);
  const comments = await Comment.find({ task: task._id })
    .populate("author", "name")
    .sort({ createdAt: 1 });
  res.json(comments);
}
