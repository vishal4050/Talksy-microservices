// Copies data from the old single "Chattu" database into the new ones.
// The old database is only read. Running it again skips what is already there.
//
//   OLD_MONGO_URI (default: MONGO_URI)   OLD_DB_NAME (default: Chattu)
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mongoose } from "@talksy/shared/db";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env") });

const { MONGO_URI = "mongodb://localhost:27017", OLD_MONGO_URI, OLD_DB_NAME } = process.env;
const { MongoClient } = mongoose.mongo;

const source = await MongoClient.connect(OLD_MONGO_URI || MONGO_URI);
const target = await MongoClient.connect(MONGO_URI);

const plan = [
  ["users", process.env.USER_DB_NAME || "talksy_users"],
  ["requests", process.env.USER_DB_NAME || "talksy_users"],
  ["chats", process.env.CHAT_DB_NAME || "talksy_chats"],
  ["messages", process.env.MESSAGE_DB_NAME || "talksy_messages"],
];

try {
  for (const [collection, dbName] of plan) {
    const from = source.db(OLD_DB_NAME || "Chattu").collection(collection);
    const to = target.db(dbName).collection(collection);
    let found = 0;
    let copied = 0;
    let batch = [];

    const flush = async () => {
      if (!batch.length) return;
      const result = await to.bulkWrite(
        batch.map((doc) => ({
          updateOne: {
            filter: { _id: doc._id },
            update: { $setOnInsert: doc },
            upsert: true,
          },
        })),
        { ordered: false }
      );
      copied += result.upsertedCount;
      batch = [];
    };

    for await (const doc of from.find()) {
      found++;
      batch.push(doc);
      if (batch.length === 500) await flush();
    }
    await flush();
    console.log(`${collection}: found ${found}, copied ${copied} -> ${dbName}`);
  }
} finally {
  await source.close();
  await target.close();
}
