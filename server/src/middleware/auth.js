import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { isObjectId } from "../utils/objectId.js";

export async function protect(req, res, next) {
  const authorization = req.headers.authorization;
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return res.status(401).json({ message: "Authentication required" });

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: "Invalid token" });
  }
  if (!decoded?.id || !isObjectId(decoded.id)) {
    return res.status(401).json({ message: "Invalid token" });
  }

  try {
    const user = await User.findById(decoded.id);
    if (!user) return res.status(401).json({ message: "User no longer exists" });

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function adminOnly(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ message: "Admin access required" });
  }
  next();
}
