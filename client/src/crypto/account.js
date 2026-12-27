// The unlocked account of this tab, and the public keys of other people.
import axios from "axios";
import { server } from "../constants/config";
import { decryptMessage, encryptMessage, parseEnvelope, NotForMeError } from "./envelope";
import { unlockIdentity } from "./keys";
import { clear, read, write } from "./store";
import { fingerprintOf, securityCode } from "./trust";

let account = null; // { userId, identity }
const directory = new Map(); // userId -> Promise<publicKeys>

export const isSupported = () => Boolean(globalThis.crypto?.subtle && globalThis.indexedDB);

const setAccount = (next) => {
  account = next;
  directory.clear();
};

/** After a login: opens the key backup and keeps the keys on this device. */
export const unlockAccount = async (user, keyBackup, backupKey) => {
  const identity = await unlockIdentity(keyBackup, backupKey, user.username);
  await clear("identity");
  await write("identity", user._id, identity);
  setAccount({ userId: user._id, identity });
};

/** After a page reload. False if this device has no keys for the user. */
export const restoreAccount = async (userId) => {
  const identity = await read("identity", userId);
  if (!identity) return false;
  setAccount({ userId, identity });
  return true;
};

export const lockAccount = async () => {
  setAccount(null);
  await clear("identity");
};

// -------------------------------------------------- public keys and trust

const contactKey = (userId) => `${account.userId}:${userId}`;

export class KeyChangedError extends Error {
  constructor() {
    super("This person's security key has changed. Messages are blocked.");
  }
}

/**
 * Remembers the first key seen for each person. Talksy never replaces a key,
 * so a different one later means someone is tampering, and it is refused.
 */
const checkFingerprint = async (userId, publicKeys) => {
  const fingerprint = await fingerprintOf(publicKeys);
  if (userId === account.userId) {
    if (fingerprint !== (await fingerprintOf(account.identity.publicKeys)))
      throw new KeyChangedError();
    return;
  }
  const known = await read("contacts", contactKey(userId));
  if (!known)
    await write("contacts", contactKey(userId), { fingerprint, verified: false });
  else if (known.fingerprint !== fingerprint) throw new KeyChangedError();
};

const fetchKeys = async (ids) => {
  const { data } = await axios.post(
    `${server}/api/v1/user/keys`, { ids }, { withCredentials: true }
  );
  return new Map(data.keys.map(({ _id, publicKeys }) => [_id, publicKeys]));
};

export const loadPublicKeys = async (ids) => {
  const missing = [...new Set(ids)].filter((id) => !directory.has(id));
  if (missing.length) {
    const request = fetchKeys(missing);
    for (const id of missing) {
      const entry = request.then(async (keys) => {
        const publicKeys = keys.get(id);
        if (publicKeys) await checkFingerprint(id, publicKeys);
        return publicKeys;
      });
      directory.set(id, entry);
      // Don't remember failures or people without keys.
      entry
        .then((keys) => keys || directory.delete(id))
        .catch(() => directory.delete(id));
    }
  }
  const keys = await Promise.all(ids.map((id) => directory.get(id)));
  return new Map(ids.map((id, index) => [id, keys[index]]));
};

export const getSecurityInfo = async (userId) => {
  const publicKeys = (await loadPublicKeys([userId])).get(userId);
  if (!publicKeys) return null;
  const [mine, theirs, known] = await Promise.all([
    fingerprintOf(account.identity.publicKeys),
    fingerprintOf(publicKeys),
    read("contacts", contactKey(userId)),
  ]);
  return { code: await securityCode(mine, theirs), verified: Boolean(known?.verified) };
};

export const setVerified = async (userId, verified) => {
  const known = await read("contacts", contactKey(userId));
  await write("contacts", contactKey(userId), { ...known, verified });
};

/**
 * Compares the members the server reports with those seen before, so nobody
 * can be slipped into a chat unnoticed. Returns the new ones.
 */
export const findNewMembers = async (chatId, memberIds) => {
  const known = await read("members", contactKey(chatId));
  if (known) return memberIds.filter((id) => !known.includes(id));
  await write("members", contactKey(chatId), memberIds);
  return [];
};

export const acceptMembers = (chatId, memberIds) =>
  write("members", contactKey(chatId), memberIds);

// --------------------------------------------------------------- messages

/** members: [{ _id, name }], including me. */
export const encryptForChat = async (chatId, members, body, mid) => {
  const keys = await loadPublicKeys(members.map(({ _id }) => _id));
  const without = members.filter(({ _id }) => !keys.get(_id));
  if (without.length)
    throw new Error(
      `${without.map(({ name }) => name).join(", ")} must upgrade their Talksy account first`
    );

  return encryptMessage({
    identity: account.identity,
    chatId,
    senderId: account.userId,
    recipients: members.map(({ _id }) => ({ _id, publicKeys: keys.get(_id) })),
    body,
    mid,
  });
};

/**
 * Replaces the text of my own message. It is encrypted for the people who could
 * read the original and are still members, so an edit shows it to nobody new.
 */
export const encryptEdit = (chatId, members, message, body) => {
  const { mid, keys } = parseEnvelope(message.content);
  const readers = members.filter(({ _id }) => Object.hasOwn(keys, _id));
  return encryptForChat(chatId, readers, { ...body, edited: true }, mid);
};

const isWebUrl = (url) => /^https?:\/\//i.test(url);

/**
 * Never throws: returns { mid, text, files } or { text, notice: true }.
 * live: the message just arrived over the socket, so it cannot be an old one.
 */
export const readMessage = async (message, chatId, { live = false } = {}) => {
  const notice = (text) => ({ text, files: [], notice: true });
  try {
    const envelope = parseEnvelope(message.content);
    if (!envelope && live) return notice("An unencrypted message was blocked");
    if (!envelope) {
      const { decryptLegacy } = await import("./legacy");
      return {
        text: await decryptLegacy(message.content),
        files: [],
        legacy: true,
        legacyUrls: message.attachments.map(({ url }) => url).filter(isWebUrl),
      };
    }

    const senderId = message.sender._id;
    const senderKeys = (await loadPublicKeys([senderId])).get(senderId);
    if (!senderKeys) return notice("The sender's account no longer exists");

    const body = await decryptMessage({
      identity: account.identity,
      myId: account.userId,
      chatId,
      senderId,
      senderKeys,
      envelope,
    });
    return {
      mid: envelope.mid,
      text: typeof body.text === "string" ? body.text : "",
      files: Array.isArray(body.files) ? body.files : [],
      edited: body.edited === true,
    };
  } catch (error) {
    if (error instanceof NotForMeError)
      return notice("Sent before you joined, so you can't read it");
    if (error instanceof KeyChangedError) return notice(error.message);
    if (axios.isAxiosError(error))
      return notice("Could not load the sender's key, please reload");
    return notice("This message was changed on the way and can't be shown");
  }
};
