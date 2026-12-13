import mongoose from "mongoose";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import User from "./models/User.js";
import Task from "./models/Task.js";
import Comment from "./models/Comment.js";
import { assertLocalDemoDatabase, upsertSeedProject, upsertSeedUser } from "./seedSync.js";

// Resolve .env beside package.json, regardless of the shell's working directory.
dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required in server/.env");

async function upsertTask(task) {
  const { title, project, createdBy } = task;
  return Task.findOneAndUpdate(
    { title, project, createdBy },
    { $setOnInsert: task },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
}

async function upsertComment(comment) {
  const { task, author, body } = comment;
  return Comment.findOneAndUpdate(
    { task, author, body },
    { $setOnInsert: comment },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
}

try {
  const seedDatabaseName = assertLocalDemoDatabase(process.env.MONGO_URI);
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });

  // Passwords are development/demo credentials documented in README.md.
  const [admin, member1, member2] = await Promise.all([
    upsertSeedUser({ name: "Alex Admin", email: "admin@taskflow.local", password: "Admin123!", role: "admin" }),
    upsertSeedUser({ name: "Sam Member", email: "member1@taskflow.local", password: "Member123!", role: "member" }),
    upsertSeedUser({ name: "Taylor Member", email: "member2@taskflow.local", password: "Member123!", role: "member" })
  ]);

  const [project1, project2] = await Promise.all([
    upsertSeedProject({
      name: "Website Revamp",
      seedKey: "taskflow-demo:website-revamp",
      description: "Refresh the company website",
      owner: admin._id,
      members: [admin._id, member1._id]
    }),
    upsertSeedProject({
      name: "Mobile App",
      seedKey: "taskflow-demo:mobile-app",
      description: "Improve the mobile experience",
      owner: member1._id,
      members: [member1._id, member2._id]
    })
  ]);

  const tasks = await Promise.all([
    upsertTask({ title: "Create landing page", description: "Build the new landing page", status: "in-progress", priority: "high", project: project1._id, assignee: member1._id, createdBy: admin._id }),
    upsertTask({ title: "Review navigation", status: "todo", priority: "medium", project: project1._id, assignee: admin._id, createdBy: admin._id }),
    upsertTask({ title: "Fix login layout", status: "done", priority: "low", project: project2._id, assignee: member2._id, createdBy: member1._id }),
    upsertTask({ title: "Add profile screen", status: "todo", priority: "high", project: project2._id, assignee: member1._id, createdBy: member1._id })
  ]);

  await Promise.all([
    upsertComment({ task: tasks[0]._id, author: admin._id, body: "Please share an update by Friday." }),
    upsertComment({ task: tasks[0]._id, author: member1._id, body: "I have started the first draft." })
  ]);

  const safeAccounts = await User.find({
    email: { $in: ["admin@taskflow.local", "member1@taskflow.local", "member2@taskflow.local"] }
  }).select("email role -_id").sort({ email: 1 }).lean();

  console.log(`Seed complete. Accounts in MongoDB database ${seedDatabaseName}:`);
  for (const account of safeAccounts) console.log(`${account.email} — ${account.role}`);
} catch (error) {
  if (error?.message?.startsWith("Seed is restricted")) console.error(error.message);
  else console.error(`Seed failed (${error?.name || "Error"}). Check MongoDB and the local taskflow_training configuration.`);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
