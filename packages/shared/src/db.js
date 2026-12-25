import mongoose from "mongoose";
import { env } from "./env.js";

// Each service passes its own database name and never opens another service's.
export const connectDB = async (dbName, logger) => {
  await mongoose.connect(env("MONGO_URI", "mongodb://localhost:27017"), { dbName });
  logger.info(`Connected to MongoDB, database "${dbName}"`);
};

export const isDBReady = () => mongoose.connection.readyState === 1;
export const closeDB = () => mongoose.disconnect();

export { mongoose };
