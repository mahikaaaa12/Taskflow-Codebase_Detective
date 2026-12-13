export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve().then(() => handler(req, res, next)).catch(next);
}

export function errorHandler(error, req, res, _next) {
  if (error?.code === 11000) {
    return res.status(409).json({ message: "A resource with those details already exists" });
  }
  if (error?.name === "ValidationError" || error?.name === "CastError" || error?.name === "BSONError") {
    return res.status(400).json({ message: "Invalid request data" });
  }

  if (error?.type === "entity.parse.failed" || error?.status === 413) {
    return res.status(error.status).json({ message: error.status === 413 ? "Request body is too large" : "Invalid JSON body" });
  }
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status >= 500) {
    const details = { method: req.method, path: req.path, error: error?.name || "Error" };
    if (typeof error?.code === "number") details.code = error.code;
    console.error("Request failed:", details);
  }
  const message = error instanceof HttpError ? error.message :
    error?.message === "Origin is not allowed" ? "Origin is not allowed" :
    status === 400 ? "Invalid request data" : status === 403 ? "Forbidden" : "Internal server error";
  return res.status(status).json({ message });
}
