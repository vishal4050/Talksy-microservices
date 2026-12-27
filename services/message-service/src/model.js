import { mongoose } from "@talksy/shared/db";

// Sender and chat are IDs owned by user-service and chat-service.
const { ObjectId } = mongoose.Schema.Types;

const schema = new mongoose.Schema(
  {
    content: { type: String, default: "" },
    attachments: [
      {
        public_id: { type: String, required: true },
        url: { type: String, required: true },
      },
    ],
    sender: { type: ObjectId, required: true },
    chat: { type: ObjectId, required: true },
    // Deleted for everyone: content and files are gone, a note stays.
    deletedAt: Date,
    // People who deleted it only for themselves.
    hiddenFor: { type: [ObjectId], default: undefined },
  },
  { timestamps: true }
);

schema.index({ chat: 1, createdAt: -1 });
schema.index({ createdAt: -1 });

export const Message = mongoose.model("Message", schema);
