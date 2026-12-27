// Runs the main features against a running Talksy: npm run smoke
// It creates four throwaway users, so don't point it at production.
// It can't read emails, so it writes its own sign up codes into Redis: REDIS_URL
// in .env must be reachable from here (npm run infra opens it).
// It uses up the login limit: wait 15 minutes, or empty Redis, to run it again.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import Redis from "ioredis";
import { io } from "socket.io-client";
// The same encryption code the browser runs.
import { decryptFile, decryptMessage, encryptFile, encryptMessage, parseEnvelope } from "../client/src/crypto/envelope.js";
import { createIdentity, createLoginId, createRecoveryCode, deriveRecoverySecrets, deriveSecrets, rewrapBackup, unlockIdentity } from "../client/src/crypto/keys.js";
import { fingerprintOf, securityCode } from "../client/src/crypto/trust.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (fs.existsSync(path.join(root, ".env"))) dotenv.config({ path: path.join(root, ".env") });

const API = process.env.API_URL || "http://localhost:3000";
const run = Date.now().toString(36);
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

const redis = new Redis(process.env.REDIS_URL);
redis.on("error", (err) => {
  console.error(`Redis is not reachable (REDIS_URL): ${err.message}`);
  process.exit(1);
});
const CODE = "123456";
/** The same as createCode in services/user-service/src/codes.js. */
const plantCode = (purpose, target) =>
  redis.set(
    `talksy:code:${purpose}:${target}`,
    createHmac("sha256", process.env.INTERNAL_API_KEY).update(`${purpose}:${target}:${CODE}`).digest("hex"),
    "EX", 600
  );
let phoneNumber = 7_000_000_000 + (Date.now() % 1_000_000_000);

let passed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    passed++;
    console.log(`  ok    ${name}`);
  } catch (err) {
    console.error(`  FAIL  ${name}\n        ${err.message}`);
    process.exitCode = 1;
  }
};

const call = async (method, url, { cookie, body, headers = {} } = {}) => {
  const isForm = body instanceof FormData;
  const res = await fetch(`${API}${url}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body && !isForm ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: isForm ? body : body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, cookie: res.headers.getSetCookie()[0]?.split(";")[0] };
};

const expect = async (status, ...args) => {
  const res = await call(...args);
  assert.equal(res.status, status, `${args[0]} ${args[1]}: ${res.status} ${JSON.stringify(res.data)}`);
  return res;
};

const PASSWORD = "correct horse battery";

const signUpForm = async (name, username) => {
  const loginId = createLoginId();
  const { loginKey, backupKey } = await deriveSecrets(loginId, PASSWORD);
  const { publicKeys, keyBackup } = await createIdentity(loginId, backupKey);
  const contact = { email: `${username}@example.com`.toLowerCase(), phone: `+91${phoneNumber++}` };
  await plantCode("check", contact.email);
  await plantCode("check", contact.phone); // only used when SMS is set up
  const form = new FormData();
  Object.entries({
    name, username, loginId, ...contact, emailCode: CODE, phoneCode: CODE, bio: "Smoke test", password: loginKey,
    publicKeys: JSON.stringify(publicKeys), keyBackup: JSON.stringify(keyBackup),
  }).forEach(([key, value]) => form.append(key, value));
  form.append("avatar", new Blob([PNG], { type: "image/png" }), "avatar.png");
  return { form, loginId, loginKey, backupKey, ...contact };
};

const signUp = async (name) => {
  const username = `${name.toLowerCase()}_${run}`;
  const { form, loginId, loginKey, backupKey, email, phone } = await signUpForm(`${name} ${run}`, username);
  const { data, cookie } = await expect(201, "POST", "/api/v1/user/new", { body: form });
  assert.ok(!data.user.password && !data.user.keyBackup, "secrets must not be in the profile");
  return {
    loginId, email, phone, id: data.user._id, name: data.user.name, username, avatar: data.user.avatar.url, cookie,
    loginKey, publicKeys: data.user.publicKeys,
    identity: await unlockIdentity(data.keyBackup, backupKey, loginId),
  };
};

const seal = (from, chatId, to, body, mid) =>
  encryptMessage({
    mid,
    identity: from.identity, chatId, senderId: from.id, body: { files: [], ...body },
    recipients: [from, ...to].map(({ id, publicKeys }) => ({ _id: id, publicKeys })),
  });

const open = (by, message, chatId, from, changes = {}) =>
  decryptMessage({
    identity: by.identity, myId: by.id, chatId, senderId: from.id, senderKeys: from.publicKeys,
    envelope: { ...parseEnvelope(message.content), ...changes },
  });

const connect = (user) =>
  new Promise((resolve, reject) => {
    const socket = io(API, { extraHeaders: { cookie: user.cookie }, forceNew: true });
    socket.on("connect", () => resolve(socket));
    socket.on("connect_error", reject);
  });

const next = (socket, event, matches = () => true) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, listener);
      reject(new Error(`no ${event} received`));
    }, 5000);
    const listener = (data) => {
      if (!matches(data)) return;
      clearTimeout(timer);
      socket.off(event, listener);
      resolve(data);
    };
    socket.on(event, listener);
  });

const befriend = async (from, to) => {
  await expect(200, "PUT", "/api/v1/user/sendrequest", { cookie: from.cookie, body: { userId: to.id } });
  const { data } = await expect(200, "GET", "/api/v1/user/notifications", { cookie: to.cookie });
  const request = data.allRequests.find(({ sender }) => sender._id === from.id);
  await expect(200, "PUT", "/api/v1/user/acceptrequest", {
    cookie: to.cookie,
    body: { requestId: request._id, accept: true },
  });
};

console.log(`Testing ${API}\n`);
const [asha, ben, chen, dara] = [
  await signUp("Asha"), await signUp("Ben"), await signUp("Chen"), await signUp("Dara"),
];
const sockets = {};
let direct, group;

await test("login works, wrong password and query objects are refused", async () => {
  const login = (body) => ({ body: { loginId: asha.loginId, password: asha.loginKey, ...body } });
  await expect(200, "POST", "/api/v1/user/login", login());
  await expect(401, "POST", "/api/v1/user/login", login({ password: ben.loginKey }));
  await expect(400, "POST", "/api/v1/user/login", login({ loginId: { $ne: null } }));
  // A real password must never be accepted, or people would get used to sending it.
  await expect(400, "POST", "/api/v1/user/login", login({ password: PASSWORD }));
});

await test("email and phone number lead to the account", async () => {
  for (const identifier of [asha.email, asha.phone]) {
    const { data } = await expect(200, "POST", "/api/v1/user/identify", { body: { identifier } });
    assert.equal(data.loginId, asha.loginId);
  }
  // The public username must not lead to the same ID, or it could be matched to an email.
  const byName = await expect(200, "POST", "/api/v1/user/identify", { body: { identifier: asha.username } });
  assert.notEqual(byName.data.loginId, asha.loginId);
  // Someone without an account gets a made up ID, not an error.
  await expect(200, "POST", "/api/v1/user/identify", { body: { identifier: "nobody@example.com" } });
});

await test("a taken username and fake pictures are refused", async () => {
  const { form } = await signUpForm("X", asha.username);
  await expect(400, "POST", "/api/v1/user/new", { body: form });
  const fake = await signUpForm("X", `x_${run}`);
  fake.form.set("avatar", new Blob(["<svg onload=alert(1)>"], { type: "image/png" }), "a.png");
  await expect(400, "POST", "/api/v1/user/new", { body: fake.form });
});

await test("private routes need a login, and headers can't fake one", async () => {
  await expect(401, "GET", "/api/v1/user/me");
  await expect(401, "GET", "/api/v1/chat/my", { headers: { "x-user-id": asha.id } });
  const { data } = await expect(200, "GET", "/api/v1/user/me", {
    cookie: asha.cookie, headers: { "x-user-id": ben.id },
  });
  assert.equal(data.user._id, asha.id);
});

await test("internal routes are not reachable from outside", async () => {
  await expect(404, "GET", "/internal/users");
  await expect(404, "GET", "/api/v1/user/internal/users", { cookie: asha.cookie });
});

await test("requests from other websites are refused", () =>
  expect(403, "GET", "/api/v1/user/me", { cookie: asha.cookie, headers: { origin: "https://evil.example" } }));

await test("the uploaded avatar can be opened", async () => {
  assert.equal((await fetch(asha.avatar)).status, 200);
});

await test("sockets connect with a login and are refused without", async () => {
  for (const user of [asha, ben, chen, dara]) sockets[user.id] = await connect(user);
  await assert.rejects(connect({ cookie: "" }));
});

await test("search finds people, friend request arrives live, accepting creates a chat", async () => {
  const found = await expect(200, "GET", `/api/v1/user/search?name=${encodeURIComponent(ben.name)}`, { cookie: asha.cookie });
  assert.deepEqual(found.data.users.map((user) => user._id), [ben.id]);
  const byName = await expect(200, "GET", `/api/v1/user/search?name=${encodeURIComponent(`@${ben.username}`)}`, { cookie: asha.cookie });
  assert.equal(byName.data.users[0].username, ben.username);
  assert.deepEqual(Object.keys(byName.data.users[0]).sort(), ["_id", "avatar", "name", "username"], "email and phone are private");

  const request = next(sockets[ben.id], "NEW_REQUEST");
  const refetch = next(sockets[asha.id], "REFETCH_CHATS");
  await befriend(asha, ben);
  await Promise.all([request, refetch]);

  const { data } = await expect(200, "GET", "/api/v1/chat/my", { cookie: asha.cookie });
  direct = data.chats[0];
  assert.equal(direct.name, ben.name);
  await expect(400, "PUT", "/api/v1/user/sendrequest", { cookie: asha.cookie, body: { userId: ben.id } });
});

const send = async (from, to, text) =>
  sockets[from.id].emitWithAck("NEW_MESSAGE", {
    chatId: direct._id, message: await seal(from, direct._id, to, { text }),
  });

await test("messages arrive live, the server only has ciphertext, both sides can read", async () => {
  const live = [next(sockets[ben.id], "NEW_MESSAGE"), next(sockets[asha.id], "NEW_MESSAGE"), next(sockets[ben.id], "NEW_MESSAGE_ALERT")];
  assert.deepEqual(await send(asha, [ben], "hello secret"), { success: true });
  const [received] = await Promise.all(live);

  const { data } = await expect(200, "GET", `/api/v1/chat/message/${direct._id}?page=1`, { cookie: ben.cookie });
  const [saved] = data.messages;
  assert.equal(saved._id, received.message._id);
  assert.ok(!JSON.stringify(data).includes("hello secret"));
  assert.equal((await open(ben, saved, direct._id, asha)).text, "hello secret");
  assert.equal((await open(asha, saved, direct._id, asha)).text, "hello secret");
});

await test("only the sender can edit a message, and it arrives live", async () => {
  const { data } = await expect(200, "GET", `/api/v1/chat/message/${direct._id}`, { cookie: asha.cookie });
  const original = data.messages.at(-1);
  const { mid } = parseEnvelope(original.content);
  const url = `/api/v1/chat/message/${original._id}`;
  const content = await seal(asha, direct._id, [ben], { text: "edited secret", edited: true }, mid);

  await expect(403, "PUT", url, { cookie: ben.cookie, body: { content } });
  await expect(400, "PUT", url, { cookie: asha.cookie, body: { content: await seal(asha, direct._id, [ben], { text: "x" }) } });
  const live = next(sockets[ben.id], "MESSAGE_EDITED");
  await expect(200, "PUT", url, { cookie: asha.cookie, body: { content } });
  const edit = await live;
  assert.equal(edit.messageId, original._id);
  assert.equal((await open(ben, edit, direct._id, asha)).text, "edited secret");
});

await test("changed, moved or forged messages are rejected by the reader", async () => {
  const content = await seal(asha, direct._id, [ben], { text: "original" });
  const other = await seal(asha, direct._id, [ben], { text: "other" });
  const message = { content };
  await open(ben, message, direct._id, asha);
  await assert.rejects(open(ben, message, direct._id, asha, { ct: parseEnvelope(other).ct }), "changed text");
  await assert.rejects(open(ben, message, "another chat", asha), "moved to another chat");
  await assert.rejects(open(ben, message, direct._id, chen), "shown as someone else's");
  await assert.rejects(open(chen, message, direct._id, asha), "read by an outsider");
  // Chen signs a message himself and claims to be Asha.
  const forged = await seal({ ...asha, identity: chen.identity }, direct._id, [ben], { text: "forged" });
  await assert.rejects(open(ben, { content: forged }, direct._id, asha), "forged");
});

await test("the server refuses plain text and wrong recipients", async () => {
  const raw = (message) => sockets[asha.id].emitWithAck("NEW_MESSAGE", { chatId: direct._id, message });
  assert.equal((await raw("plain text")).message, "Message is not encrypted");
  assert.match((await send(asha, [ben, chen], "too many")).message, /Members changed/);
  assert.match((await send(asha, [], "too few")).message, /Members changed/);
});

await test("both people see the same security code, others don't", async () => {
  const [a, b, c] = await Promise.all([asha, ben, chen].map((user) => fingerprintOf(user.publicKeys)));
  assert.equal(await securityCode(a, b), await securityCode(b, a));
  assert.notEqual(await securityCode(a, b), await securityCode(a, c));
  const { data } = await expect(200, "POST", "/api/v1/user/keys", { cookie: asha.cookie, body: { ids: [ben.id] } });
  assert.deepEqual(data.keys[0].publicKeys, ben.publicKeys);
});

await test("a second tab of the same user also gets messages", async () => {
  const tab = await connect(ben);
  const both = Promise.all([next(tab, "NEW_MESSAGE"), next(sockets[ben.id], "NEW_MESSAGE")]);
  await send(asha, [ben], "both tabs");
  await both;
  tab.disconnect();
});

await test("outsiders can't read, open, send to or delete a chat", async () => {
  await expect(403, "GET", `/api/v1/chat/message/${direct._id}`, { cookie: chen.cookie });
  await expect(403, "GET", `/api/v1/chat/${direct._id}`, { cookie: chen.cookie });
  await expect(403, "DELETE", `/api/v1/chat/${direct._id}`, { cookie: chen.cookie });
  const ack = await send(chen, [ben], "hi");
  assert.equal(ack.success, false);
});

await test("typing and online status work", async () => {
  const typing = next(sockets[ben.id], "START_TYPING");
  sockets[asha.id].emit("START_TYPING", { chatId: direct._id });
  assert.equal((await typing).chatId, direct._id);

  const online = next(sockets[asha.id], "ONLINE_USERS");
  sockets[asha.id].emit("GET_ONLINE_USERS");
  assert.deepEqual(await online, [ben.id], "only contacts may be listed");

  const offline = next(sockets[asha.id], "PRESENCE", ({ userId }) => userId === ben.id);
  sockets[ben.id].disconnect();
  assert.equal((await offline).online, false);
  sockets[ben.id] = await connect(ben);
});

let fileUrl;
await test("files are stored encrypted and only members can open them", async () => {
  const files = await Promise.all([
    encryptFile(new File([PNG], "photo.png", { type: "image/png" })),
    encryptFile(new File(["some private notes"], "salary.txt", { type: "text/plain" })),
  ]);
  const form = new FormData();
  form.append("chatId", direct._id);
  form.append("content", await seal(asha, direct._id, [ben], { text: "", files: files.map(({ info }) => info) }));
  files.forEach(({ blob }) => form.append("files", blob, "encrypted"));

  const live = next(sockets[ben.id], "NEW_MESSAGE");
  await expect(200, "POST", "/api/v1/chat/message", { cookie: asha.cookie, body: form });
  const { message } = await live;
  assert.ok(!JSON.stringify(message).includes("salary"), "file names must be encrypted");

  const { files: infos } = await open(ben, message, direct._id, asha);
  fileUrl = message.attachments[1].url;
  const stored = await (await fetch(fileUrl)).arrayBuffer();
  assert.ok(!Buffer.from(stored).includes("private notes"));
  assert.equal(Buffer.from(await decryptFile(stored, infos[1])).toString(), "some private notes");
  const damaged = new Uint8Array(stored);
  damaged[3] ^= 1;
  await assert.rejects(decryptFile(damaged, infos[1]));
});

await test("messages can be deleted for everyone or only for me", async () => {
  const url = `/api/v1/chat/message/${direct._id}`;
  const list = async (user) => (await expect(200, "GET", url, { cookie: user.cookie })).data.messages;
  const [first] = await list(asha);

  await expect(200, "PUT", `/api/v1/chat/message/${first._id}/hide`, { cookie: ben.cookie });
  assert.ok(!(await list(ben)).some(({ _id }) => _id === first._id));
  assert.ok((await list(asha)).some(({ _id }) => _id === first._id));

  await expect(403, "DELETE", `/api/v1/chat/message/${first._id}`, { cookie: ben.cookie });
  const live = next(sockets[ben.id], "MESSAGE_DELETED");
  await expect(200, "DELETE", `/api/v1/chat/message/${first._id}`, { cookie: asha.cookie });
  assert.equal((await live).messageId, first._id);
  const deleted = (await list(asha)).find(({ _id }) => _id === first._id);
  assert.ok(deleted.deletedAt && !deleted.content);
});

await test("groups: create, rename, add, remove and leave", async () => {
  await befriend(asha, chen);
  await befriend(asha, dara);
  await expect(403, "POST", "/api/v1/chat/new", { cookie: ben.cookie, body: { name: "Strangers", members: [chen.id, dara.id] } });
  const welcome = next(sockets[ben.id], "ALERT");
  await expect(201, "POST", "/api/v1/chat/new", { cookie: asha.cookie, body: { name: "Team", members: [ben.id, chen.id] } });
  assert.match((await welcome).message, /Welcome to Team/);

  const { data } = await expect(200, "GET", "/api/v1/chat/my/groups", { cookie: asha.cookie });
  group = data.groups[0];

  const free = await expect(200, "GET", `/api/v1/user/friends?chatId=${group._id}`, { cookie: asha.cookie });
  assert.deepEqual(free.data.friends.map((friend) => friend._id), [dara.id]);

  await expect(200, "PUT", `/api/v1/chat/${group._id}`, { cookie: asha.cookie, body: { name: "Team 2" } });
  await expect(403, "PUT", `/api/v1/chat/${group._id}`, { cookie: ben.cookie, body: { name: "Mine" } });
  await expect(200, "PUT", "/api/v1/chat/addmembers", { cookie: asha.cookie, body: { chatId: group._id, members: [dara.id] } });
  await expect(200, "PUT", "/api/v1/chat/removemember", { cookie: asha.cookie, body: { chatId: group._id, userId: chen.id } });
  await expect(400, "DELETE", `/api/v1/chat/leave/${group._id}`, { cookie: ben.cookie });
  await expect(200, "PUT", "/api/v1/chat/addmembers", { cookie: asha.cookie, body: { chatId: group._id, members: [chen.id] } });
  await expect(200, "DELETE", `/api/v1/chat/leave/${group._id}`, { cookie: asha.cookie });

  const details = await expect(200, "GET", `/api/v1/chat/${group._id}?populate=true`, { cookie: ben.cookie });
  assert.equal(details.data.chat.name, "Team 2");
  assert.equal(details.data.chat.members.length, 3);
  assert.notEqual(details.data.chat.creator, asha.id);
});

await test("admin panel data", async () => {
  await expect(401, "GET", "/api/v1/admin/stats", { cookie: asha.cookie });
  await expect(401, "POST", "/api/v1/admin/verify", { body: { secretKey: "wrong" } });
  const { cookie } = await expect(200, "POST", "/api/v1/admin/verify", { body: { secretKey: process.env.ADMIN_SECRET_KEY } });
  const { data } = await expect(200, "GET", "/api/v1/admin/stats", { cookie });
  assert.ok(data.stats.usersCount >= 4 && data.stats.messagesCount >= 3);
  assert.equal(data.stats.messagesChart.length, 7);
  const users = await expect(200, "GET", "/api/v1/admin/users", { cookie });
  assert.equal(users.data.users.find((user) => user._id === asha.id).friends, 3);
  const chats = await expect(200, "GET", "/api/v1/admin/chats", { cookie });
  assert.equal(chats.data.chats.find((chat) => chat._id === direct._id).totalMessages, 3);
  const messages = await expect(200, "GET", "/api/v1/admin/messages", { cookie });
  assert.ok(messages.data.messages.every((message) => !("content" in message)));
  await expect(200, "POST", "/api/v1/admin/logout", { cookie });
  await expect(401, "GET", "/api/v1/admin/stats", { cookie });
});

await test("deleting a chat also deletes its messages and files", async () => {
  await expect(200, "DELETE", `/api/v1/chat/${direct._id}`, { cookie: asha.cookie });
  await expect(404, "GET", `/api/v1/chat/message/${direct._id}`, { cookie: asha.cookie });
  if (!fileUrl.startsWith(API)) return; // Cloudinary keeps a cached copy for a while
  for (let i = 0; i < 20; i++) {
    if ((await fetch(fileUrl, { cache: "no-store" })).status === 404) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("file still exists");
});

await test("changing the password keeps the keys and logs out other devices", async () => {
  const other = await expect(200, "POST", "/api/v1/user/login", { body: { loginId: ben.loginId, password: ben.loginKey } });
  const otherSocket = await connect({ cookie: other.cookie });
  const kicked = new Promise((resolve) => otherSocket.on("disconnect", resolve));

  const before = await deriveSecrets(ben.loginId, PASSWORD);
  const after = await deriveSecrets(ben.loginId, "another long password");
  await expect(401, "POST", "/api/v1/user/backup", { cookie: ben.cookie, body: { password: after.loginKey } });
  const backup = await expect(200, "POST", "/api/v1/user/backup", { cookie: ben.cookie, body: { password: before.loginKey } });
  await expect(200, "PUT", "/api/v1/user/password", {
    cookie: ben.cookie,
    body: {
      password: before.loginKey, newPassword: after.loginKey,
      keyBackup: await rewrapBackup(backup.data.keyBackup, before.backupKey, after.backupKey, ben.loginId),
    },
  });
  await kicked;
  await expect(401, "GET", "/api/v1/user/me", { cookie: other.cookie });
  await expect(200, "GET", "/api/v1/user/me", { cookie: ben.cookie });
  await expect(401, "POST", "/api/v1/user/login", { body: { loginId: ben.loginId, password: before.loginKey } });
  const { data } = await expect(200, "POST", "/api/v1/user/login", { body: { loginId: ben.loginId, password: after.loginKey } });
  const identity = await unlockIdentity(data.keyBackup, after.backupKey, ben.loginId);
  assert.deepEqual(identity.publicKeys, ben.publicKeys);
});

await test("a forgotten password can be replaced with the recovery code", async () => {
  const code = await deriveRecoverySecrets(asha.loginId, createRecoveryCode());
  const now = await deriveSecrets(asha.loginId, PASSWORD);
  const { data: { keyBackup } } = await expect(200, "POST", "/api/v1/user/backup", { cookie: asha.cookie, body: { password: now.loginKey } });
  await expect(200, "PUT", "/api/v1/user/recovery", {
    cookie: asha.cookie,
    body: {
      password: now.loginKey, recoveryKey: code.loginKey,
      recoveryBackup: await rewrapBackup(keyBackup, now.backupKey, code.backupKey, asha.loginId),
    },
  });

  const login = { loginId: asha.loginId, recoveryKey: code.loginKey };
  await expect(401, "POST", "/api/v1/user/recover", { body: { ...login, recoveryKey: now.loginKey } });
  const { data: { recoveryBackup } } = await expect(200, "POST", "/api/v1/user/recover", { body: login });
  const after = await deriveSecrets(asha.loginId, "a brand new password");
  const { data } = await expect(200, "PUT", "/api/v1/user/recover", {
    body: {
      ...login, newPassword: after.loginKey,
      keyBackup: await rewrapBackup(recoveryBackup, code.backupKey, after.backupKey, asha.loginId),
    },
  });
  await expect(401, "GET", "/api/v1/user/me", { cookie: asha.cookie });
  const identity = await unlockIdentity(data.keyBackup, after.backupKey, asha.loginId);
  assert.deepEqual(identity.publicKeys, asha.publicKeys);
});

await test("a password reset by code gives new keys and tells friends", async () => {
  await plantCode("reset", dara.id);
  await expect(400, "POST", "/api/v1/user/forgot/verify", { body: { identifier: dara.email, code: "000000" } });
  const { data: proof } = await expect(200, "POST", "/api/v1/user/forgot/verify", { body: { identifier: dara.email, code: CODE } });
  const after = await deriveSecrets(dara.loginId, "one more password");
  const keys = await createIdentity(dara.loginId, after.backupKey);
  const told = next(sockets[chen.id], "KEYS_CHANGED");
  const reset = { resetToken: proof.resetToken, newPassword: after.loginKey, ...keys };
  await expect(200, "PUT", "/api/v1/user/reset", { body: reset });
  assert.equal((await told).userId, dara.id);
  await expect(400, "PUT", "/api/v1/user/reset", { body: reset });
  const { data } = await expect(200, "POST", "/api/v1/user/keys", { cookie: chen.cookie, body: { ids: [dara.id] } });
  assert.deepEqual(data.keys[0].publicKeys, keys.publicKeys);
  assert.deepEqual(data.keys[0].previousKeys, [dara.publicKeys]);
});

await test("logout ends the session and the live connection at once", async () => {
  const kicked = new Promise((resolve) => sockets[chen.id].on("disconnect", resolve));
  await expect(200, "POST", "/api/v1/user/logout", { cookie: chen.cookie });
  await kicked;
  await expect(401, "GET", "/api/v1/user/me", { cookie: chen.cookie });
});

await test("guessing a password is stopped per account", async () => {
  for (let i = 0; i < 25; i++) {
    const { status } = await call("POST", "/api/v1/user/login", { body: { loginId: dara.loginId, password: ben.loginKey } });
    if (status === 429) return;
  }
  throw new Error("never blocked");
});

Object.values(sockets).forEach((socket) => socket.disconnect());
redis.disconnect();
console.log(`\n${passed} checks passed${process.exitCode ? ", some failed" : ""}`);
