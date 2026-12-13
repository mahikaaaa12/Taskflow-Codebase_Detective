import mongoose from "mongoose";
import app from "./app.js";
import { config } from "./config.js";

try {
  await mongoose.connect(config.mongoUri);
  app.listen(config.port, () => console.log(`TaskFlow API listening on port ${config.port}`));
} catch {
  console.error("MongoDB connection failed. Check the configured MongoDB service and URI.");
  process.exit(1);
}
