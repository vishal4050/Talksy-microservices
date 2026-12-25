import { mongoose } from "@talksy/shared/db";

const { ObjectId } = mongoose.Schema.Types;

const schema = new mongoose.Schema(
  {
    status: {
      type: String,
      default: "pending",
      enum: ["pending", "accepted", "rejected"],
    },
    sender: { type: ObjectId, ref: "User", required: true },
    receiver: { type: ObjectId, ref: "User", required: true, index: true },
  },
  { timestamps: true }
);

schema.index({ sender: 1, receiver: 1 }, { unique: true });

export const Request = mongoose.model("Request", schema);
