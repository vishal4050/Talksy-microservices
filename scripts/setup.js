// Creates .env and client/.env from the examples, with random secrets.
// Existing files are left alone.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

for (const folder of [".", "client"]) {
  const target = path.join(root, folder, ".env");
  const label = path.join(folder, ".env");
  if (fs.existsSync(target)) {
    console.log(`${label} already exists, not changed`);
    continue;
  }
  // The same placeholder always gets the same value, so MONGO_URI and
  // MONGO_PASSWORD stay in step.
  const secrets = new Map();
  const secretFor = (placeholder) => {
    if (!secrets.has(placeholder))
      secrets.set(placeholder, randomBytes(32).toString("hex"));
    return secrets.get(placeholder);
  };
  const example = fs.readFileSync(path.join(root, folder, ".env.example"), "utf8");
  fs.writeFileSync(target, example.replace(/change_me\w+/g, secretFor), {
    mode: 0o600, // only readable by you
  });
  console.log(`Created ${label}`);
}

console.log("Your admin panel password is ADMIN_SECRET_KEY in .env");
