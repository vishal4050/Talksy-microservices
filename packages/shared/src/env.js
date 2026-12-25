import dotenv from "dotenv";
import path from "node:path";

// A service's own .env wins, then the .env in the project root.
// Real environment variables (Docker, hosting panel) win over both.
dotenv.config({
  path: [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../../.env"),
  ],
});

export const isProduction = process.env.NODE_ENV === "production";

export const env = (name, fallback) => {
  const value = process.env[name]?.trim();
  if (value) return value;
  if (fallback !== undefined) return fallback;
  throw new Error(
    `Missing environment variable ${name}. Run "npm run setup" or copy .env.example to .env`
  );
};

export const envList = (name, fallback = "") =>
  env(name, fallback)
    .split(",")
    .map((item) => item.trim().replace(/\/$/, ""))
    .filter(Boolean);
