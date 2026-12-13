import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

export function parseClientOrigins(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("CLIENT_URL must contain at least one trusted frontend origin");
  }

  return new Set(value.split(",").map((entry) => {
    const raw = entry.trim();
    let parsed;
    try { parsed = new URL(raw); } catch { throw new Error("CLIENT_URL contains an invalid origin"); }
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password ||
        parsed.search || parsed.hash || !["", "/"].includes(parsed.pathname)) {
      throw new Error("CLIENT_URL values must be HTTP(S) origins without paths or credentials");
    }
    return parsed.origin;
  }));
}

export function validateEnvironment(env = process.env) {
  if (typeof env.MONGO_URI !== "string" || !/^mongodb(?:\+srv)?:\/\//i.test(env.MONGO_URI)) {
    throw new Error("MONGO_URI must be configured with a MongoDB connection URI");
  }
  if (typeof env.JWT_SECRET !== "string" || !env.JWT_SECRET.trim()) {
    throw new Error("JWT_SECRET is required");
  }

  const nodeEnv = env.NODE_ENV || "development";
  if (nodeEnv === "production") {
    const secret = env.JWT_SECRET.trim();
    const estimatedEntropyBits = secret.length * Math.log2(new Set(secret).size);
    if (secret.length < 32 || estimatedEntropyBits < 128 || /replace|change|example|default|password|taskflow|secret/i.test(secret)) {
      throw new Error("JWT_SECRET must be a strong, unique secret of at least 32 characters in production");
    }
  }

  const clientOrigins = parseClientOrigins(env.CLIENT_URL);
  return {
    mongoUri: env.MONGO_URI,
    jwtSecret: env.JWT_SECRET,
    clientOrigins,
    port: Number(env.PORT) || 5000,
    nodeEnv
  };
}

export const config = validateEnvironment();
