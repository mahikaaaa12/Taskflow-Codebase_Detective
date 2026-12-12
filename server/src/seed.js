import mongoose from "mongoose";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import User from "./models/User.js";
import Project from "./models/Project.js";
import Task from "./models/Task.js";
import Comment from "./models/Comment.js";

dotenv.config();
await mongoose.connect(process.env.MONGO_URI);

await Promise.all([User.deleteMany({}), Project.deleteMany({}), Task.deleteMany({}), Comment.deleteMany({})]);

const password = await bcrypt.hash("Admin123!", 10);
const memberPassword = await bcrypt.hash("Member123!", 10);
const [admin, member, member2] = await User.create([
  { name: "Alex Admin", email: "admin@taskflow.local", password, role: "admin" },
  { name: "Sam Member", email: "member@taskflow.local", password: memberPassword, role: "member" },
  { name: "Taylor Member", email: "member2@taskflow.local", password: memberPassword, role: "member" }
]);

const [project1, project2] = await Project.create([
  { name: "Website Revamp", description: "Refresh the company website", owner: admin._id, members: [admin._id, member._id] },
  { name: "Mobile App", description: "Improve the mobile experience", owner: member._id, members: [member._id, member2._id] }
]);

const tasks = await Task.create([
  { title: "Create landing page", description: "Build the new landing page", status: "in-progress", priority: "high", project: project1._id, assignee: member._id, createdBy: admin._id },
  { title: "Review navigation", status: "todo", priority: "medium", project: project1._id, assignee: admin._id, createdBy: admin._id },
  { title: "Fix login layout", status: "done", priority: "low", project: project2._id, assignee: member2._id, createdBy: member._id },
  { title: "Add profile screen", status: "todo", priority: "high", project: project2._id, assignee: member._id, createdBy: member._id }
]);

await Comment.create([
  { task: tasks[0]._id, author: admin._id, body: "Please share an update by Friday." },
  { task: tasks[0]._id, author: member._id, body: "I have started the first draft." }
]);

console.log("Seed complete. Training users and sample data created.");
await mongoose.disconnect();
