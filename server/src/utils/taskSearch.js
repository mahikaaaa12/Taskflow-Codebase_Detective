import { HttpError } from "../middleware/errors.js";

export function parseSearchQuery(value) {
  if (value === undefined) return "";
  if (typeof value !== "string") throw new HttpError(400, "Invalid search query");
  const search = value.trim();
  if (search.length > 100) throw new HttpError(400, "Search query is too long");
  return search;
}

export function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
