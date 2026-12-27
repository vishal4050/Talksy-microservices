import { mongoose } from "@talksy/shared/db";

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    bio: { type: String, required: true },
    // Public: friends find and recognise each other by it.
    username: { type: String, required: true, unique: true, trim: true },
    // Private and random. The browser mixes it into the password keys, so it is
    // given to whoever wants to log in with an email or phone number. It must
    // not be the username, or anyone could look up who owns a phone number.
    // Missing on older accounts, where the username does this job.
    loginId: { type: String, unique: true, sparse: true },
    // Missing on accounts from before they were asked for, until the user adds
    // them. "sparse" lets any number of accounts have none.
    email: { type: String, unique: true, sparse: true },
    phone: { type: String, unique: true, sparse: true },
    phoneVerified: Boolean,
    // bcrypt hash of a login key that the browser derives from the password.
    // The password itself is never sent here.
    password: { type: String, required: true, select: false },
    // Missing on accounts from the old Talksy until they are upgraded.
    keyVersion: Number,
    publicKeys: { encryption: String, signing: String },
    // Keys from before a password reset without a recovery code.
    previousKeys: {
      type: [{ _id: false, encryption: String, signing: String }],
      select: false,
    },
    keysChangedAt: Date,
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
