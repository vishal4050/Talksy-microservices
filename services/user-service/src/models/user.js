import { mongoose } from "@talksy/shared/db";

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    bio: { type: String, required: true },
    username: { type: String, required: true, unique: true, trim: true },
    // bcrypt hash of a login key that the browser derives from the password.
    // The password itself is never sent here.
    password: { type: String, required: true, select: false },
    // Missing on accounts from the old Talksy until they are upgraded.
    keyVersion: Number,
    publicKeys: { encryption: String, signing: String },
    // Private keys, encrypted in the browser with a key only the user has.
    keyBackup: { type: { iv: String, ct: String }, select: false },
    // For a forgotten password: the same private keys, encrypted with a recovery
    // code that only the user has, and the hash of a key derived from that code.
    recovery: {
      type: { key: String, backup: { iv: String, ct: String } },
      select: false,
    },
    recoverySetAt: Date,
    avatar: {
      public_id: String,
      url: { type: String, required: true },
    },
  },
  { timestamps: true }
);

export const User = mongoose.model("User", schema);
