import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import app from "../src/app.js";
import { config, parseClientOrigins, validateEnvironment } from "../src/config.js";
import { errorHandler } from "../src/middleware/errors.js";
import User from "../src/models/User.js";
import Project from "../src/models/Project.js";
import Task from "../src/models/Task.js";
import Comment from "../src/models/Comment.js";
import { upsertSeedProject, upsertSeedUser } from "../src/seedSync.js";

const suffix = randomUUID();
const created = { users: [], projects: [], tasks: [], comments: [] };
const tokens = {};
let server;
let baseUrl;
let admin;
let member1;
let member2;
let noTaskMember;
let project1;
let project2;
let emptyProject;
let adminEmptyProject;
let sharedProject;
let task1;
let task2;
let taskToDelete;
let taskInProgress;
let taskDone;
let comment1;
let comment2;

async function request(path, { user = "member1", method = "GET", body, origin, token } = {}) {
  const headers = {};
  if (token || tokens[user]) headers.Authorization = `Bearer ${token || tokens[user]}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (origin) headers.Origin = origin;
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let data = null;
  try { data = await response.json(); } catch { /* Empty response bodies are allowed. */ }
  return { response, data };
}

async function addUser(email, tokenKey, role) {
  const user = await User.create({
    name: `Security ${role}`,
    email,
    password: await bcrypt.hash("SecurityTest123!", 10),
    role
  });
  created.users.push(user._id);
  tokens[tokenKey] = jwt.sign({ id: user._id, role }, config.jwtSecret, { expiresIn: "5m" });
  return user;
}

async function addProject(name, owner, members = []) {
  const project = await Project.create({ name: `${name}-${suffix}`, owner: owner._id, members: members.map((member) => member._id) });
  created.projects.push(project._id);
  return project;
}

async function addTask(title, project, creator, assignee, status = "todo") {
  const task = await Task.create({ title: `${title}-${suffix}`, project: project._id, createdBy: creator._id, assignee: assignee?._id, status });
  created.tasks.push(task._id);
  return task;
}

before(async () => {
  await mongoose.connect(config.mongoUri);
  admin = await addUser(`admin-${suffix}@security.test`, "admin", "admin");
  member1 = await addUser(`member1-${suffix}@security.test`, "member1", "member");
  member2 = await addUser(`member2-${suffix}@security.test`, "member2", "member");
  noTaskMember = await addUser(`no-task-${suffix}@security.test`, "noTaskMember", "member");

  project1 = await addProject("Member one project", member1, [member1]);
  project2 = await addProject("Member two project", member2, [member2]);
  emptyProject = await addProject("Empty owned project", member1, [member1]);
  adminEmptyProject = await addProject("Empty admin project", member2, [member2]);
  sharedProject = await addProject("Shared destination", member1, [member1, member2]);
  await addProject("No task project", noTaskMember, [noTaskMember]);
  task1 = await addTask("Accessible task", project1, admin, member1);
  task2 = await addTask("Private task", project2, member2, member2);
  taskToDelete = await addTask("Deletable task", project1, member1, member1);
  taskInProgress = await addTask("In progress task", project1, admin, member1, "in-progress");
  taskDone = await addTask("Completed task", project1, admin, member1, "done");
  comment1 = await Comment.create({ task: task1._id, author: member1._id, body: "Visible fixture comment" });
  created.comments.push(comment1._id);
  comment2 = await Comment.create({ task: task2._id, author: member2._id, body: "Private fixture comment" });
  created.comments.push(comment2._id);

  server = app.listen(0);
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test("registration creates a normalized member account with a hashed password and usable session", async (t) => {
  const email = `new-member-${suffix}@taskflow.test`;
  const password = "MemberDemo123!";
  await t.test("valid registration ignores a client-supplied role and returns a member token", async () => {
    const { response, data } = await request("/api/auth/register", {
      method: "POST", user: "missing", body: { name: "  New Member  ", email: ` ${email.toUpperCase()} `, password, role: "admin" }
    });
    assert.equal(response.status, 201);
    assert.equal(data.user.email, email);
    assert.equal(data.user.name, "New Member");
    assert.equal(data.user.role, "member");
    assert.ok(data.token);
    const saved = await User.findOne({ email });
    assert.ok(saved);
    created.users.push(saved._id);
    assert.notEqual(saved.password, password);
    assert.equal(await bcrypt.compare(password, saved.password), true);
    const current = await request("/api/auth/me", { token: data.token, user: "none" });
    assert.equal(current.response.status, 200);
    assert.equal(current.data.user.role, "member");
    const login = await request("/api/auth/login", { method: "POST", user: "missing", body: { email, password } });
    assert.equal(login.response.status, 200);
    assert.equal(login.data.user.id, data.user.id);
  });
  await t.test("invalid and duplicate registrations are rejected", async () => {
    assert.equal((await request("/api/auth/register", { method: "POST", user: "missing", body: { name: " ", email, password } })).response.status, 400);
    assert.equal((await request("/api/auth/register", { method: "POST", user: "missing", body: { name: "Valid", email: "bad-email", password } })).response.status, 400);
    const duplicate = await request("/api/auth/register", { method: "POST", user: "missing", body: { name: "Duplicate", email, password } });
    assert.equal(duplicate.response.status, 409);
    const wrongPassword = await request("/api/auth/login", { method: "POST", user: "missing", body: { email, password: "wrong" } });
    assert.equal(wrongPassword.response.status, 401);
  });
});

test("seed synchronization updates only managed demo fields and preserves record IDs", async (t) => {
  const email = `seed-sync-${suffix}@taskflow.test`;
  const password = "SeedDemo123!";
  await t.test("user reruns synchronize profile, role and configured password without rehashing unchanged credentials", async () => {
    const first = await upsertSeedUser({ name: "Seed Fixture", email, password, role: "member" });
    created.users.push(first._id);
    const originalHash = first.password;
    await User.updateOne({ _id: first._id }, { $set: { name: "Outdated Name", role: "admin" } });
    const second = await upsertSeedUser({ name: "Seed Fixture Updated", email: email.toUpperCase(), password, role: "member" });
    assert.equal(String(second._id), String(first._id));
    assert.equal(second.name, "Seed Fixture Updated");
    assert.equal(second.role, "member");
    assert.equal(second.password, originalHash);
    assert.equal(await bcrypt.compare(password, second.password), true);
    const unrelatedEmail = `unrelated-${suffix}@taskflow.test`;
    const unrelated = await User.create({ name: "Unrelated", email: unrelatedEmail, password: await bcrypt.hash(password, 10), role: "member" });
    created.users.push(unrelated._id);
    const reloaded = await User.findById(unrelated._id);
    assert.equal(reloaded.name, "Unrelated");
  });

  await t.test("project reruns synchronize owner and membership while retaining IDs and task references", async () => {
    const seedKey = `taskflow-test:${suffix}`;
    const legacy = await Project.create({ name: `Seed Project ${suffix}`, description: "Old description", owner: member1._id, members: [member1._id] });
    const first = await upsertSeedProject({ seedKey, name: `Seed Project ${suffix}`, description: "Old description", owner: member1._id, members: [member1._id] });
    assert.equal(String(first._id), String(legacy._id));
    created.projects.push(first._id);
    const dependent = await addTask("Seed linked task", first, member1, member1);
    const second = await upsertSeedProject({ seedKey, name: `Seed Project ${suffix}`, description: "Updated description", owner: member2._id, members: [member2._id] });
    assert.equal(String(second._id), String(first._id));
    assert.equal(second.description, "Updated description");
    assert.equal(String(second.owner), String(member2._id));
    assert.deepEqual(second.members.map(String), [String(member2._id)]);
    assert.equal(String((await Task.findById(dependent._id)).project), String(first._id));
    const third = await upsertSeedProject({ seedKey, name: `Seed Project ${suffix}`, description: "Updated description", owner: member2._id, members: [member2._id] });
    assert.equal(String(third._id), String(first._id));
    assert.equal(await Project.countDocuments({ seedKey }), 1);
  });
});

test("task search treats regular-expression syntax as literal and validates query shape and length", async (t) => {
  const patterns = [".", "*", "+", "?", "(", ")", "[", "]", "$", "^", "\\"];
  const exactTasks = new Map();
  for (const pattern of patterns) {
    const task = await Task.create({ title: `literal ${pattern} marker ${suffix}`, project: project1._id, createdBy: member1._id, status: "todo" });
    created.tasks.push(task._id);
    exactTasks.set(pattern, task);
  }
  await t.test("special regex characters match only titles containing those literal characters", async () => {
    for (const [pattern, expected] of exactTasks) {
      const { response, data } = await request(`/api/tasks?search=${encodeURIComponent(pattern)}&status=todo&project=${project1._id}`);
      assert.equal(response.status, 200, `search ${JSON.stringify(pattern)}`);
      assert.ok(data.some(task => task._id === String(expected._id)), `literal result missing for ${JSON.stringify(pattern)}`);
      assert.ok(data.every(task => task.project._id === String(project1._id) && task.status === "todo"));
    }
    const caseInsensitive = await request(`/api/tasks?search=${encodeURIComponent("LITERAL . MARKER")}`);
    assert.equal(caseInsensitive.response.status, 200);
    assert.ok(caseInsensitive.data.some(task => task._id === String(exactTasks.get(".")._id)));
    const inaccessible = await request(`/api/tasks?search=${encodeURIComponent("Private task")}`, { user: "member1" });
    assert.equal(inaccessible.response.status, 200);
    assert.ok(inaccessible.data.every(task => task.project._id !== String(project2._id)));
  });
  await t.test("blank input is ignored and malformed or oversized input is rejected", async () => {
    assert.equal((await request("/api/tasks?search=%20%20%20")).response.status, 200);
    assert.equal((await request(`/api/tasks?search=${"a".repeat(101)}`)).response.status, 400);
    assert.equal((await request("/api/tasks?search[]=one")).response.status, 400);
    assert.equal((await request("/api/tasks?search=one&search=two")).response.status, 400);
  });
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  // Remove only exact fixture IDs created by this test run.
  if (created.comments.length) await Comment.deleteMany({ _id: { $in: created.comments } });
  if (created.tasks.length) await Task.deleteMany({ _id: { $in: created.tasks } });
  if (created.projects.length) await Project.deleteMany({ _id: { $in: created.projects } });
  if (created.users.length) await User.deleteMany({ _id: { $in: created.users } });
  await mongoose.disconnect();
});

test("admin can list tasks across projects; members are restricted to project membership", async (t) => {
  await t.test("admin lists both fixture projects", async () => {
    const { response, data } = await request("/api/tasks", { user: "admin" });
    assert.equal(response.status, 200);
    assert.ok(data.some((task) => task._id === String(task1._id)));
    assert.ok(data.some((task) => task._id === String(task2._id)));
  });

  await t.test("member lists only accessible project tasks", async () => {
    const { response, data } = await request("/api/tasks", { user: "member1" });
    assert.equal(response.status, 200);
    assert.ok(data.some((task) => task._id === String(task1._id)));
    assert.ok(data.every((task) => task.project?._id !== String(project2._id)));
  });

  await t.test("member cannot request an unrelated project by query string", async () => {
    const { response } = await request(`/api/tasks?project=${project2._id}`, { user: "member1" });
    assert.equal(response.status, 403);
    const malformed = await request("/api/tasks?project=not-an-id", { user: "member1" });
    assert.equal(malformed.response.status, 400);
  });

  await t.test("existing status and search filters are preserved", async () => {
    const { response, data } = await request(`/api/tasks?status=todo&search=${encodeURIComponent(suffix)}`, { user: "member1" });
    assert.equal(response.status, 200);
    assert.ok(data.every((task) => task.status === "todo" && task.title.includes(suffix)));
    const invalid = await request("/api/tasks?status=unknown", { user: "member1" });
    assert.equal(invalid.response.status, 400);
  });
});

test("dashboard statistics match visible projects and explicit task statuses", async (t) => {
  await t.test("member totals include accessible tasks regardless of creator and project count follows listing", async () => {
    const [taskList, dashboard, projects] = await Promise.all([
      request("/api/tasks", { user: "member1" }),
      request("/api/dashboard", { user: "member1" }),
      request("/api/projects", { user: "member1" })
    ]);
    assert.equal(taskList.response.status, 200);
    assert.equal(dashboard.response.status, 200);
    assert.equal(dashboard.data.total, taskList.data.length);
    assert.equal(dashboard.data.projectCount, projects.data.length);
    assert.equal(dashboard.data.completed, taskList.data.filter((task) => task.status === "done").length);
    assert.equal(dashboard.data.inProgress, taskList.data.filter((task) => task.status === "in-progress").length);
    assert.equal(dashboard.data.pending, taskList.data.filter((task) => ["todo", "in-progress"].includes(task.status)).length);
    assert.equal(dashboard.data.pending + dashboard.data.completed, dashboard.data.total);
    assert.ok(taskList.data.some((task) => task._id === String(task1._id) && task.createdBy?._id === String(admin._id)));
  });

  await t.test("admin dashboard matches all visible tasks and projects", async () => {
    const [taskList, dashboard, projects] = await Promise.all([
      request("/api/tasks", { user: "admin" }),
      request("/api/dashboard", { user: "admin" }),
      request("/api/projects", { user: "admin" })
    ]);
    assert.equal(dashboard.response.status, 200);
    assert.equal(dashboard.data.total, taskList.data.length);
    assert.equal(dashboard.data.projectCount, projects.data.length);
    assert.equal(dashboard.data.completed, taskList.data.filter((task) => task.status === "done").length);
    assert.equal(dashboard.data.pending + dashboard.data.completed, dashboard.data.total);
  });

  await t.test("empty visible project set has zero-safe statistics", async () => {
    const { response, data } = await request("/api/dashboard", { user: "noTaskMember" });
    assert.equal(response.status, 200);
    assert.deepEqual(data, { total: 0, completed: 0, inProgress: 0, pending: 0, completionRate: 0, projectCount: 1 });
  });

  await t.test("changing status updates refreshed statistics", async () => {
    const update = await request(`/api/tasks/${taskInProgress._id}`, { method: "PUT", user: "admin", body: { status: "done" } });
    assert.equal(update.response.status, 200);
    const refreshed = await request("/api/dashboard", { user: "member1" });
    assert.equal(refreshed.data.completed, 2);
    assert.equal(refreshed.data.inProgress, 0);
    assert.equal(refreshed.data.pending + refreshed.data.completed, refreshed.data.total);
    const restore = await request(`/api/tasks/${taskInProgress._id}`, { method: "PUT", user: "admin", body: { status: "in-progress" } });
    assert.equal(restore.response.status, 200);
  });
});

test("/auth/me returns the authenticated user's profile without credential fields", async (t) => {
  for (const [userKey, user] of [["admin", admin], ["member1", member1]]) {
    await t.test(`${userKey} receives their own profile`, async () => {
      const { response, data } = await request("/api/auth/me", { user: userKey });
      assert.equal(response.status, 200);
      assert.deepEqual(data.user, { id: String(user._id), name: user.name, email: user.email, role: user.role });
      assert.ok(!Object.hasOwn(data.user, "password"));
    });
  }
  await t.test("unauthenticated profile request is rejected", async () => {
    const { response } = await request("/api/auth/me", { user: "none" });
    assert.equal(response.status, 401);
  });
});

test("asynchronous controller failures reach the centralized JSON error handler", async () => {
  const originalFind = Project.find;
  const originalConsoleError = console.error;
  console.error = () => {};
  Project.find = () => ({ distinct: () => Promise.reject(new Error("simulated database failure with private details")) });
  try {
    const { response, data } = await request("/api/dashboard", { user: "admin" });
    assert.equal(response.status, 500);
    assert.deepEqual(data, { message: "Internal server error" });
    assert.ok(!JSON.stringify(data).includes("private details"));
  } finally {
    Project.find = originalFind;
    console.error = originalConsoleError;
  }
});

test("task updates enforce access, field whitelist, assignment and destination membership", async (t) => {
  await t.test("member updates a task in their project", async () => {
    const { response, data } = await request(`/api/tasks/${task1._id}`, { method: "PUT", body: { title: "Updated by member" } });
    assert.equal(response.status, 200);
    assert.equal(data.title, "Updated by member");
  });

  await t.test("member cannot update another project's task", async () => {
    const { response } = await request(`/api/tasks/${task2._id}`, { method: "PUT", body: { title: "No access" } });
    assert.equal(response.status, 403);
  });

  await t.test("administrator can update a task outside their projects", async () => {
    const { response, data } = await request(`/api/tasks/${task2._id}`, { method: "PUT", user: "admin", body: { description: "Admin authorized update" } });
    assert.equal(response.status, 200);
    assert.equal(data.description, "Admin authorized update");
  });

  await t.test("createdBy and other protected fields are rejected", async () => {
    const { response } = await request(`/api/tasks/${task1._id}`, { method: "PUT", body: { createdBy: String(member2._id) } });
    assert.equal(response.status, 400);
    const persisted = await Task.findById(task1._id);
    assert.equal(String(persisted.createdBy), String(admin._id));
  });

  await t.test("member cannot move a task into an inaccessible project", async () => {
    const { response } = await request(`/api/tasks/${task1._id}`, { method: "PUT", body: { project: String(project2._id) } });
    assert.equal(response.status, 403);
    const persisted = await Task.findById(task1._id);
    assert.equal(String(persisted.project), String(project1._id));
  });

  await t.test("assignee must be an existing member of the destination project", async () => {
    const invalid = await request(`/api/tasks/${task1._id}`, { method: "PUT", body: { assignee: String(member2._id) } });
    assert.equal(invalid.response.status, 400);
    const missing = await request(`/api/tasks/${task1._id}`, { method: "PUT", body: { assignee: String(new mongoose.Types.ObjectId()) } });
    assert.equal(missing.response.status, 404);
    const valid = await request(`/api/tasks/${task1._id}`, { method: "PUT", body: { assignee: String(member1._id), priority: "high" } });
    assert.equal(valid.response.status, 200);
    assert.equal(String(valid.data.assignee), String(member1._id));
  });

  await t.test("moving a task validates the destination assignment", async () => {
    const moved = await request(`/api/tasks/${task1._id}`, {
      method: "PUT", body: { project: String(sharedProject._id), assignee: String(member2._id) }
    });
    assert.equal(moved.response.status, 200);
    assert.equal(String(moved.data.project), String(sharedProject._id));
    assert.equal(String(moved.data.assignee), String(member2._id));
    const restored = await request(`/api/tasks/${task1._id}`, {
      method: "PUT", body: { project: String(project1._id), assignee: String(member1._id) }
    });
    assert.equal(restored.response.status, 200);
  });

  await t.test("invalid task IDs and missing tasks return 400 and 404", async () => {
    assert.equal((await request("/api/tasks/not-an-id", { method: "PUT", body: { title: "x" } })).response.status, 400);
    assert.equal((await request("/api/tasks/not-an-id/comments")).response.status, 400);
    assert.equal((await request(`/api/tasks/${new mongoose.Types.ObjectId()}`, { method: "PUT", body: { title: "x" } })).response.status, 404);
  });
});

test("task creation validates assignees while preserving unassigned tasks", async (t) => {
  await t.test("valid project member can be assigned", async () => {
    const { response, data } = await request("/api/tasks", {
      method: "POST", body: { title: `Assigned-${suffix}`, project: String(project1._id), assignee: String(member1._id) }
    });
    assert.equal(response.status, 201);
    assert.equal(String(data.assignee), String(member1._id));
    created.tasks.push(new mongoose.Types.ObjectId(data._id));
  });

  await t.test("task can remain unassigned", async () => {
    const { response, data } = await request("/api/tasks", {
      method: "POST", body: { title: `Unassigned-${suffix}`, project: String(project1._id) }
    });
    assert.equal(response.status, 201);
    assert.ok(data.assignee == null);
    created.tasks.push(new mongoose.Types.ObjectId(data._id));
  });

  await t.test("malformed, nonexistent, and non-member assignees are rejected", async () => {
    const malformed = await request("/api/tasks", {
      method: "POST", body: { title: `Bad-id-${suffix}`, project: String(project1._id), assignee: "not-an-id" }
    });
    const nonexistent = await request("/api/tasks", {
      method: "POST", body: { title: `Missing-${suffix}`, project: String(project1._id), assignee: String(new mongoose.Types.ObjectId()) }
    });
    const outsider = await request("/api/tasks", {
      method: "POST", body: { title: `Outsider-${suffix}`, project: String(project1._id), assignee: String(member2._id) }
    });
    assert.equal(malformed.response.status, 400);
    assert.equal(nonexistent.response.status, 404);
    assert.equal(outsider.response.status, 400);
  });
});

test("task deletion checks permission before removing comments", async (t) => {
  await t.test("unrelated member cannot delete task or its comments", async () => {
    const { response } = await request(`/api/tasks/${task2._id}`, { method: "DELETE", user: "member1" });
    assert.equal(response.status, 403);
    assert.ok(await Task.exists({ _id: task2._id }));
    assert.ok(await Comment.exists({ _id: comment2._id }));
  });

  await t.test("creator can delete their task and associated comments", async () => {
    const comment = await Comment.create({ task: taskToDelete._id, author: member1._id, body: "Delete fixture" });
    created.comments.push(comment._id);
    const { response } = await request(`/api/tasks/${taskToDelete._id}`, { method: "DELETE", user: "member1" });
    assert.equal(response.status, 200);
    assert.equal(await Comment.countDocuments({ task: taskToDelete._id }), 0);
  });
});

test("project operations require owner or administrator and protect dependent tasks", async (t) => {
  await t.test("member can create a project without choosing its owner or membership", async () => {
    const { response, data } = await request("/api/projects", {
      method: "POST", user: "member1", body: { name: `  UI created ${suffix}  `, description: "Created through project API", owner: String(member2._id), members: [String(member2._id)] }
    });
    assert.equal(response.status, 201);
    assert.equal(data.name, `UI created ${suffix}`);
    assert.equal(String(data.owner), String(member1._id));
    assert.deepEqual(data.members.map(String), [String(member1._id)]);
    created.projects.push(new mongoose.Types.ObjectId(data._id));
    const list = await request("/api/projects", { user: "member1" });
    assert.ok(list.data.some((project) => project._id === data._id));
  });

  await t.test("owner can update project details", async () => {
    const { response, data } = await request(`/api/projects/${project1._id}`, { method: "PUT", body: { name: "Owner updated project" } });
    assert.equal(response.status, 200);
    assert.equal(data.name, "Owner updated project");
  });

  await t.test("non-owner cannot update or delete a project", async () => {
    const update = await request(`/api/projects/${project1._id}`, { method: "PUT", user: "member2", body: { name: "Unauthorized" } });
    const deletion = await request(`/api/projects/${project1._id}`, { method: "DELETE", user: "member2" });
    assert.equal(update.response.status, 403);
    assert.equal(deletion.response.status, 403);
  });

  await t.test("ownership and membership changes are rejected", async () => {
    const { response } = await request(`/api/projects/${project1._id}`, { method: "PUT", body: { owner: String(member2._id), members: [String(member2._id)] } });
    assert.equal(response.status, 400);
    const persisted = await Project.findById(project1._id);
    assert.equal(String(persisted.owner), String(member1._id));
  });

  await t.test("owner cannot delete a project while tasks depend on it", async () => {
    const { response } = await request(`/api/projects/${project1._id}`, { method: "DELETE", user: "member1" });
    assert.equal(response.status, 409);
    assert.ok(await Project.exists({ _id: project1._id }));
    assert.ok(await Task.exists({ project: project1._id }));
  });

  await t.test("administrator cannot delete a project with dependent tasks", async () => {
    const { response } = await request(`/api/projects/${project2._id}`, { method: "DELETE", user: "admin" });
    assert.equal(response.status, 409);
    assert.ok(await Task.exists({ project: project2._id }));
  });

  await t.test("owner can delete an empty project; admin can manage other projects", async () => {
    const removed = await request(`/api/projects/${emptyProject._id}`, { method: "DELETE", user: "member1" });
    assert.equal(removed.response.status, 200);
    const ownerProjects = await request("/api/projects", { user: "member1" });
    assert.ok(ownerProjects.data.every((project) => project._id !== String(emptyProject._id)));
    const adminUpdate = await request(`/api/projects/${project2._id}`, { method: "PUT", user: "admin", body: { description: "Admin update" } });
    assert.equal(adminUpdate.response.status, 200);
    const adminDelete = await request(`/api/projects/${adminEmptyProject._id}`, { method: "DELETE", user: "admin" });
    assert.equal(adminDelete.response.status, 200);
  });

  await t.test("invalid and missing project IDs return 400 and 404", async () => {
    assert.equal((await request("/api/projects/not-an-id", { method: "PUT", body: { name: "x" } })).response.status, 400);
    assert.equal((await request(`/api/projects/${new mongoose.Types.ObjectId()}`, { method: "DELETE" })).response.status, 404);
  });
});

test("comments are scoped to accessible tasks and always use the authenticated author", async (t) => {
  await t.test("member reads and adds comments on an accessible task", async () => {
    const listed = await request(`/api/tasks/${task1._id}/comments`, { user: "member1" });
    assert.equal(listed.response.status, 200);
    assert.ok(listed.data.some((comment) => comment._id === String(comment1._id)));
    const added = await request(`/api/tasks/${task1._id}/comments`, {
      method: "POST", user: "member1", body: { body: " New comment ", author: String(member2._id) }
    });
    assert.equal(added.response.status, 201);
    assert.equal(String(added.data.author), String(member1._id));
    created.comments.push(new mongoose.Types.ObjectId(added.data._id));
  });

  await t.test("member cannot read or comment on an inaccessible task", async () => {
    assert.equal((await request(`/api/tasks/${task2._id}/comments`, { user: "member1" })).response.status, 403);
    assert.equal((await request(`/api/tasks/${task2._id}/comments`, { method: "POST", user: "member1", body: { body: "no" } })).response.status, 403);
  });

  await t.test("empty comments and unknown tasks are rejected", async () => {
    assert.equal((await request(`/api/tasks/${task1._id}/comments`, { method: "POST", body: { body: "   " } })).response.status, 400);
    assert.equal((await request(`/api/tasks/${new mongoose.Types.ObjectId()}/comments`)).response.status, 404);
  });
});

test("CORS only allows configured origins and handles non-browser clients", async (t) => {
  await t.test("trusted local origin receives credentialed CORS headers", async () => {
    const { response } = await request("/api/health", { method: "OPTIONS", origin: "http://localhost:5173" });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("access-control-allow-origin"), "http://localhost:5173");
    assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  });

  await t.test("untrusted origin is rejected", async () => {
    const { response, data } = await request("/api/health", { origin: "https://untrusted.example" });
    assert.equal(response.status, 403);
    assert.equal(data.message, "Origin is not allowed");
  });

  await t.test("requests without Origin remain available to non-browser clients", async () => {
    const { response } = await request("/api/health");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
  });
});

test("environment validation rejects missing and weak production secrets", async (t) => {
  await t.test("missing JWT_SECRET is rejected", () => {
    assert.throws(() => validateEnvironment({ MONGO_URI: "mongodb://localhost/db", JWT_SECRET: "", CLIENT_URL: "http://localhost:5173" }), /JWT_SECRET is required/);
  });

  await t.test("weak production JWT_SECRET is rejected", () => {
    assert.throws(() => validateEnvironment({ MONGO_URI: "mongodb://localhost/db", JWT_SECRET: "replace-this-local-training-secret", CLIENT_URL: "https://app.example", NODE_ENV: "production" }), /strong, unique secret/);
  });

  await t.test("strong production secret and comma-separated origins are accepted", () => {
    const result = validateEnvironment({ MONGO_URI: "mongodb://localhost/db", JWT_SECRET: "R4ndom-Unique-Production-Key-890123456789", CLIENT_URL: "https://app.example, http://localhost:5173", NODE_ENV: "production" });
    assert.equal(result.clientOrigins.size, 2);
    assert.ok(result.clientOrigins.has("https://app.example"));
  });

  await t.test("origin parser rejects paths and malformed origins", () => {
    assert.throws(() => parseClientOrigins("https://app.example/path"), /without paths/);
    assert.throws(() => parseClientOrigins("not-an-origin"), /invalid origin/);
  });

  await t.test("server startup fails when JWT_SECRET is missing", () => {
    const cwd = fileURLToPath(new URL("..", import.meta.url));
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", "import('./src/server.js')"], {
      cwd,
      env: { ...process.env, MONGO_URI: config.mongoUri, JWT_SECRET: "", CLIENT_URL: "http://localhost:5173" },
      encoding: "utf8"
    });
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes("JWT_SECRET is required"));
  });

  await t.test("server startup fails with a weak production JWT_SECRET", () => {
    const cwd = fileURLToPath(new URL("..", import.meta.url));
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", "import('./src/server.js')"], {
      cwd,
      env: { ...process.env, MONGO_URI: config.mongoUri, JWT_SECRET: "short", CLIENT_URL: "https://app.example", NODE_ENV: "production" },
      encoding: "utf8"
    });
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes("strong, unique secret"));
  });

  await t.test(".env is ignored and frontend API code contains no backend secrets", () => {
    const cwd = fileURLToPath(new URL("..", import.meta.url));
    const ignored = spawnSync("git", ["check-ignore", "--", ".env"], { cwd, encoding: "utf8" });
    assert.equal(ignored.status, 0);
    const apiSource = readFileSync(new URL("../../client/src/api.js", import.meta.url), "utf8");
    assert.doesNotMatch(apiSource, /JWT_SECRET|MONGO_URI/);
  });
});

test("generic server errors do not leak internal details", () => {
  const previousError = console.error;
  let logged = "";
  console.error = (...args) => { logged += args.join(" "); };
  try {
    const capture = (error) => {
      let status;
      let body;
      errorHandler(error, { method: "GET", path: "/test" }, {
        status(code) { status = code; return this; },
        json(value) { body = value; return this; }
      }, () => {});
      return { status, body };
    };
    const unexpected = capture(new Error("mongodb://secret-user:secret-password@internal/db JWT_SECRET=hidden"));
    const dbError = capture(Object.assign(new Error("internal database address and credentials"), { name: "MongoServerError" }));
    const validation = capture(new mongoose.Error.ValidationError(new User({})));
    const cast = capture(new mongoose.Error.CastError("ObjectId", "bad-id", "_id"));
    const duplicate = capture(Object.assign(new Error("duplicate secret details"), { code: 11000 }));

    assert.deepEqual(unexpected, { status: 500, body: { message: "Internal server error" } });
    assert.deepEqual(dbError, { status: 500, body: { message: "Internal server error" } });
    assert.deepEqual(validation, { status: 400, body: { message: "Invalid request data" } });
    assert.deepEqual(cast, { status: 400, body: { message: "Invalid request data" } });
    assert.deepEqual(duplicate, { status: 409, body: { message: "A resource with those details already exists" } });
  } finally {
    console.error = previousError;
  }
  assert.ok(!logged.includes("internal database"));
  assert.ok(!logged.includes("secret-password"));
});

test("protected routes reject requests without a valid JWT", async (t) => {
  await t.test("missing token returns 401", async () => {
    const { response } = await request("/api/tasks", { token: null, user: "missing" });
    assert.equal(response.status, 401);
  });
  await t.test("invalid token returns 401", async () => {
    const { response } = await request("/api/tasks", { token: "not.a.jwt", user: "missing" });
    assert.equal(response.status, 401);
  });
  await t.test("token containing a malformed user ID returns 401", async () => {
    const malformedIdToken = jwt.sign({ id: "not-an-object-id" }, config.jwtSecret);
    const { response } = await request("/api/tasks", { token: malformedIdToken, user: "missing" });
    assert.equal(response.status, 401);
  });
});
