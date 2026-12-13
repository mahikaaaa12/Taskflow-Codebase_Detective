import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { HttpError } from "../middleware/errors.js";

function makeToken(user) {
  return jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "7d" });
}

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function register(req, res) {
  const { name, password } = req.body || {};
  const normalizedEmail = normalizeEmail(req.body?.email);
  if (typeof name !== "string" || !name.trim() || !normalizedEmail || !isValidEmail(normalizedEmail) || typeof password !== "string" || !password) {
    throw new HttpError(400, "Name, email and password are required");
  }
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) throw new HttpError(409, "Email already registered");
  const hashed = await bcrypt.hash(password, 10);
  const user = await User.create({ name: name.trim(), email: normalizedEmail, password: hashed });
  res.status(201).json({ token: makeToken(user), user: { id: user._id, name: user.name, email: user.email, role: user.role } });
}

export async function login(req, res) {
  const normalizedEmail = normalizeEmail(req.body?.email);
  const password = req.body?.password;
  const user = normalizedEmail ? await User.findOne({ email: normalizedEmail }) : null;
  if (!user || typeof password !== "string" || !(await bcrypt.compare(password, user.password))) {
    throw new HttpError(401, "Invalid email or password");
  }
  res.json({ token: makeToken(user), user: { id: user._id, name: user.name, email: user.email, role: user.role } });
}

export async function getCurrentUser(req, res) {
  res.json({
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role
    }
  });
}
