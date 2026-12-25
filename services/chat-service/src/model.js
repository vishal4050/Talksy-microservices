import { mongoose } from "@talksy/shared/db";

// Members and creator are IDs of users owned by user-service.
const { ObjectId } = mongoose.Schema.Types;

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    groupChat: { type: Boolean, default: false },
    creator: ObjectId,
    members: { type: [ObjectId], index: true },
  },
  { timestamps: true }
);

schema.methods.hasMember = function (userId) {
  return this.members.some((id) => id.toString() === userId.toString());
};

export const Chat = mongoose.model("Chat", schema);
