import { body, createService, env, isAuthenticated, validate } from "@talksy/shared";
import { closeDB, connectDB, isDBReady } from "@talksy/shared/db";
import express from "express";
import multer from "multer";
import { bus, logger } from "./clients.js";
import {
  checkReset,
  identify,
  resetAccount,
  sendContactCodes,
  sendReset,
  sendSignupCodes,
  setContact,
  setUsername,
} from "./controllers/account.js";
import {
  changePassword,
  getKeyBackup,
  getMyProfile,
  getPublicKeys,
  getRecoveryBackup,
  login,
  logout,
  newUser,
  resetPassword,
  setRecovery,
  upgradeAccount,
} from "./controllers/auth.js";
import {
  acceptFriendRequest,
  getMyFriends,
  getMyNotifications,
  searchUser,
  sendFriendRequest,
} from "./controllers/friends.js";
import { getAllUsers, getUserStats, getUsersByIds } from "./controllers/internal.js";
import { isLoginId, toEmail, toPhone, toUsername } from "./normalize.js";

const { app, start, protect } = createService({
  name: "user-service",
  port: 4001,
  logger,
  checks: { mongo: isDBReady, redis: bus.isReady },
});
protect();

const singleAvatar = multer({
  limits: { fileSize: Number(env("MAX_FILE_SIZE_MB", "5")) * 1024 * 1024 },
}).single("avatar");

// isString also blocks query objects such as {"$ne": null}.
const text = (field, label, max) =>
  body(field, `Please Enter ${label} (up to ${max} characters)`)
    .isString()
    .trim()
    .isLength({ min: 1, max });
const username = () => text("username", "Username", 50);

// Checks the field and rewrites it to the form that is stored.
const contactField = (field, message, normalize) =>
  body(field, message)
    .isString()
    .bail()
    .customSanitizer(normalize)
    .custom((value) => value !== null);
const contact = () => [
  contactField("email", "Please enter a valid email address", toEmail),
  contactField(
    "phone", "Please enter a valid phone number, such as +91 98765 43210", toPhone
  ),
];
const sixDigits = (field) =>
  body(field, "The code has 6 digits").isString().trim().matches(/^\d{6}$/);
const contactCodes = () => [sixDigits("emailCode"), sixDigits("phoneCode").optional()];
const identifier = () => text("identifier", "Email, Phone or Username", 254);

const newUsername = () =>
  contactField(
    "username",
    "Usernames have 3 to 20 letters, numbers, dots or underscores, and start with a letter",
    toUsername
  );
const loginId = () => text("loginId", "Account", 50);

// The browser sends a derived 32 byte key instead of the password. Checking
// the shape makes sure a real password can never end up here by mistake.
const loginKey = (field = "password") =>
  body(field, "Please update the app and try again")
    .isString()
    .matches(/^[A-Za-z0-9+/]{43}=$/);

// Sign up is a multipart form, where objects arrive as JSON text.
const jsonField = (field, isValid) =>
  body(field, `Invalid ${field}`)
    .customSanitizer((value) => {
      if (typeof value !== "string") return value;
      try {
        return JSON.parse(value);
      } catch {
        return null;
      }
    })
    .custom((value) => Boolean(value) && isValid(value));

const isBase64 = (value, min, max) =>
  typeof value === "string" &&
  value.length >= min &&
  value.length <= max &&
  /^[A-Za-z0-9+/]+=*$/.test(value);
const publicKeys = () =>
  jsonField(
    "publicKeys",
    // Uncompressed P-256 points: 65 bytes.
    (keys) => isBase64(keys.encryption, 88, 88) && isBase64(keys.signing, 88, 88)
  );
const isKeyBackup = ({ iv, ct }) => isBase64(iv, 16, 16) && isBase64(ct, 100, 4000);
const keyBackup = (field = "keyBackup") => jsonField(field, isKeyBackup);

const user = express.Router();

user.post(
  "/new",
  singleAvatar,
  validate(
    text("name", "Name", 50),
    newUsername(),
    body("loginId", "Please update the app and try again").isString().custom(isLoginId),
    text("bio", "Bio", 300),
    ...contact(),
    ...contactCodes(),
    loginKey(),
    publicKeys(),
    keyBackup()
  ),
  newUser
);
user.post("/signup-code", validate(newUsername(), ...contact()), sendSignupCodes);
user.post("/identify", validate(identifier()), identify);
user.post("/login", validate(loginId(), loginKey()), login);
user.post(
  "/upgrade",
  validate(
    username(),
    body("oldPassword", "Please Enter Old Password").isString().isLength({ min: 1, max: 200 }),
    loginKey(),
    publicKeys(),
    keyBackup()
  ),
  upgradeAccount
);
user.post("/forgot", validate(identifier()), sendReset);
user.post("/forgot/verify", validate(identifier(), sixDigits("code")), checkReset);
user.put(
  "/reset",
  validate(
    body("resetToken", "Please start again").isString().isLength({ min: 43, max: 43 }),
    loginKey("newPassword"),
    publicKeys(),
    keyBackup()
  ),
  resetAccount
);
user.post("/recover", validate(loginId(), loginKey("recoveryKey")), getRecoveryBackup);
user.put(
  "/recover",
  validate(loginId(), loginKey("recoveryKey"), loginKey("newPassword"), keyBackup()),
  resetPassword
);
user.post("/logout", logout);

user.use(isAuthenticated);
user.get("/me", getMyProfile);
user.post("/backup", validate(loginKey()), getKeyBackup);
user.put(
  "/password",
  validate(loginKey(), loginKey("newPassword"), keyBackup()),
  changePassword
);
user.post("/contact-code", validate(...contact()), sendContactCodes);
user.put(
  "/contact",
  validate(
    loginKey(),
    ...contact(),
    ...contactCodes(),
    body("newLogin", "Please update the app and try again")
      .optional()
      .custom(
        (value) =>
          isLoginId(value?.loginId) &&
          isBase64(value.password, 44, 44) &&
          isKeyBackup(value.keyBackup ?? {})
      )
  ),
  setContact
);
user.put("/username", validate(newUsername()), setUsername);
user.put(
  "/recovery",
  validate(loginKey(), loginKey("recoveryKey"), keyBackup("recoveryBackup")),
  setRecovery
);
user.post(
  "/keys",
  validate(body("ids").isArray({ min: 1, max: 100 }), body("ids.*").isMongoId()),
  getPublicKeys
);
user.get("/search", searchUser);
user.put(
  "/sendrequest",
  validate(body("userId", "Invalid User ID").isMongoId()),
  sendFriendRequest
);
user.put(
  "/acceptrequest",
  validate(
    body("requestId", "Invalid Request ID").isMongoId(),
    body("accept", "Accept must be a boolean").isBoolean({ strict: true })
  ),
  acceptFriendRequest
);
user.get("/notifications", getMyNotifications);
user.get("/friends", getMyFriends);

app.use("/api/v1/user", user);

// Called by other services only, the gateway never forwards these.
app.post("/internal/users/batch", validate(body("ids").isArray()), getUsersByIds);
app.get("/internal/users", getAllUsers);
app.get("/internal/stats", getUserStats);

await connectDB(env("USER_DB_NAME", "talksy_users"), logger);
start(async () => {
  await bus.close();
  await closeDB();
});
