import mongoose from "mongoose";
import { HttpError } from "../middleware/errors.js";

export function isObjectId(value) {
  return mongoose.isObjectIdOrHexString(value);
}

export function requireObjectId(value, label = "resource") {
  if (!isObjectId(value)) throw new HttpError(400, `Invalid ${label} ID`);
  return value;
}
