import bcrypt from "bcryptjs";
import User from "./models/User.js";
import Project from "./models/Project.js";

export function assertLocalDemoDatabase(uri, nodeEnv = process.env.NODE_ENV || "development") {
  let parsed;
  try { parsed = new URL(uri); } catch { throw new Error("Seed requires a valid local demo MongoDB URI"); }
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, "").split("/")[0] || "");
  if (nodeEnv === "production" || !["localhost", "127.0.0.1", "::1"].includes(parsed.hostname) || databaseName !== "taskflow_training") {
    throw new Error("Seed is restricted to the local taskflow_training demo database; no data was changed");
  }
  return databaseName;
}

export async function upsertSeedUser({ name, email, password, role }) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (!existing) {
    const hashedPassword = await bcrypt.hash(password, 10);
    return User.findOneAndUpdate(
      { email: normalizedEmail },
      { $setOnInsert: { name, email: normalizedEmail, password: hashedPassword, role } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
  }

  // Only accounts named in the local demo seed are managed here. Avoid changing
  // the hash when the configured demo password already matches.
  const updates = { name, email: normalizedEmail, role };
  if (!(await bcrypt.compare(password, existing.password))) updates.password = await bcrypt.hash(password, 10);
  existing.set(updates);
  await existing.save();
  return existing;
}

export async function upsertSeedProject({ seedKey, name, description, owner, members }) {
  const fields = { seedKey, name, description, owner, members };
  // Adopt the exact legacy seed identity once, then use its persistent key.
  // Both paths update by _id to keep task references stable.
  const existing = await Project.findOne({ seedKey }) || await Project.findOne({ name, owner, seedKey: { $exists: false } });
  if (existing) {
    return Project.findOneAndUpdate({ _id: existing._id }, { $set: fields }, { new: true, runValidators: true });
  }
  return Project.findOneAndUpdate(
    { seedKey }, { $set: fields },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
}
