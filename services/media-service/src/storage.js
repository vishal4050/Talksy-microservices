import { env } from "@talksy/shared";
import { v2 as cloudinary } from "cloudinary";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

// Files are { buffer, extension }: ".bin" is an encrypted file, everything else
// is an avatar image. File names sent by users are never used.

const localStorage = () => {
  const folder = path.resolve(env("LOCAL_UPLOAD_DIR", "./uploads"));
  const publicUrl = env("PUBLIC_API_URL", "http://localhost:3000").replace(/\/$/, "");

  return {
    name: "local",
    folder,
    init: () => fs.mkdir(folder, { recursive: true }),
    upload: async ({ buffer, extension }) => {
      const fileName = `${randomUUID()}${extension}`;
      await fs.writeFile(path.join(folder, fileName), buffer);
      return { public_id: fileName, url: `${publicUrl}/media/${fileName}` };
    },
    remove: async (publicIds) => {
      await Promise.all(
        publicIds.map((id) => fs.rm(path.join(folder, path.basename(id)), { force: true }))
      );
    },
  };
};

const cloudinaryStorage = () => {
  cloudinary.config({
    cloud_name: env("CLOUDINARY_CLOUD_NAME"),
    api_key: env("CLOUDINARY_API_KEY"),
    api_secret: env("CLOUDINARY_API_SECRET"),
    secure: true,
  });

  return {
    name: "cloudinary",
    init: async () => {},
    upload: ({ buffer, extension }) =>
      new Promise((resolve, reject) => {
        const encrypted = extension === ".bin";
        cloudinary.uploader
          .upload_stream(
            {
              resource_type: encrypted ? "raw" : "image",
              // Raw files keep their extension only if it is part of the ID.
              public_id: `${randomUUID()}${encrypted ? extension : ""}`,
            },
            (error, result) =>
              error
                ? reject(new Error(`Cloudinary upload failed: ${error.message}`))
                : resolve({ public_id: result.public_id, url: result.secure_url })
          )
          .end(buffer);
      }),
    // Only the ID is stored with a message, so each type is tried.
    // Cloudinary answers "not found" for the others, which is fine.
    remove: async (publicIds) => {
      await Promise.all(
        publicIds.flatMap((id) =>
          ["image", "video", "raw"].map((resource_type) =>
            cloudinary.uploader.destroy(id, { resource_type, invalidate: true })
          )
        )
      );
    },
  };
};

const useCloudinary = [
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
].every((name) => env(name, ""));

export const storage = useCloudinary ? cloudinaryStorage() : localStorage();
