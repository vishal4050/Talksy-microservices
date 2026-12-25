import {
  DOMAIN,
  ErrorHandler,
  TryCatch,
  createEventBus,
  createLogger,
  createService,
  env,
} from "@talksy/shared";
import express from "express";
import multer from "multer";
import path from "node:path";
import { storage } from "./storage.js";

const logger = createLogger("media-service");
const bus = createEventBus(logger);
const { app, start, protect } = createService({
  name: "media-service",
  port: 4004,
  logger,
  checks: { redis: bus.isReady },
});

// Decided by the first bytes of the file, not by what the browser claims.
const imageExtension = (buffer) => {
  const starts = (hex, offset = 0) =>
    buffer.subarray(offset, offset + hex.length / 2).toString("hex") === hex;
  if (starts("89504e470d0a1a0a")) return ".png";
  if (starts("ffd8ff")) return ".jpg";
  if (starts("47494638")) return ".gif";
  if (starts("52494646") && starts("57454250", 8)) return ".webp";
  return null;
};

// Public, but useless without the key inside the message (except avatars), and
// the random file names cannot be guessed.
if (storage.folder)
  app.use(
    "/media",
    express.static(storage.folder, {
      index: false,
      immutable: true,
      maxAge: "30d",
      setHeaders: (res, filePath) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
        if (path.extname(filePath) === ".bin")
          res.setHeader("Content-Disposition", "attachment");
      },
    }),
    (_req, _res, next) => next(new ErrorHandler("File not found", 404))
  );

protect();

const upload = multer({
  limits: { fileSize: Number(env("MAX_FILE_SIZE_MB", "5")) * 1024 * 1024 + 16 },
}).array("files", 5);

const save = async (files) => {
  const results = await Promise.allSettled(files.map(storage.upload));
  const saved = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
  const failed = results.find((r) => r.status === "rejected");
  if (!failed) return saved;

  logger.error("Upload failed", failed.reason);
  await storage
    .remove(saved.map((file) => file.public_id))
    .catch((err) => logger.error("Cleanup failed", err));
  throw new ErrorHandler("Could not upload files", 502);
};

const requireFiles = (req, _res, next) =>
  next(req.files?.length ? undefined : new ErrorHandler("No files received", 400));

app.post(
  "/internal/media/avatar",
  upload,
  requireFiles,
  TryCatch(async (req, res) => {
    const files = req.files.map(({ buffer }) => {
      const extension = imageExtension(buffer);
      if (!extension)
        throw new ErrorHandler("Avatar must be a PNG, JPEG, GIF or WebP image", 400);
      return { buffer, extension };
    });
    res.status(201).json({ files: await save(files) });
  })
);

app.post(
  "/internal/media/encrypted",
  upload,
  requireFiles,
  TryCatch(async (req, res) => {
    const files = req.files.map(({ buffer }) => ({ buffer, extension: ".bin" }));
    res.status(201).json({ files: await save(files) });
  })
);

await storage.init();
await bus.subscribe("media-service", {
  [DOMAIN.MEDIA_ORPHANED]: ({ publicIds }) => storage.remove(publicIds),
});
logger.info(`Storing files with: ${storage.name}`);
start(() => bus.close());
