// The unlocked account of this tab, and the public keys of other people.
import axios from "axios";
import { server } from "../constants/config";
import {
  decryptMessage,
  encryptMessage,
  NotForMeError,
  parseEnvelope,
  SignatureError,
} from "./envelope";
import { loginIdOf, unlockIdentity } from "./keys";
import { clear, read, write } from "./store";
import { fingerprintOf, securityCode } from "./trust";

let account = null; // { userId, identity, keysChangedAt }
const directory = new Map(); // userId -> Promise<keys>, see checkKeys

export const isSupported = () => Boolean(globalThis.crypto?.subtle && globalThis.indexedDB);

const setAccount = (next) => {
  account = next;
  directory.clear();
};

/** After a login: opens the key backup and keeps the keys on this device. */
export const unlockAccount = async (user, keyBackup, backupKey) => {
  const identity = await unlockIdentity(keyBackup, backupKey, loginIdOf(user));
  await clear("identity");
  await write("identity", user._id, identity);
  setAccount({ userId: user._id, identity, keysChangedAt: user.keysChangedAt });
};

/** After a page reload. False if this device has no keys for the user. */
export const restoreAccount = async (user) => {
  const identity = await read("identity", user._id);
  if (!identity) return false;
  setAccount({ userId: user._id, identity, keysChangedAt: user.keysChangedAt });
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
    super("The security code has changed. Confirm the new one to read this.");
  }
}

/**
 * Remembers the first key seen for each person. A different one later means that
 * they reset their password without a recovery code, or that someone is
 * tampering. Only the user can tell, so the new key is not used until they
 * confirm it (trustKeys). Returns:
 *   current    the key the server reports now
 *   isChanged  current is not confirmed yet
 *   older      confirmed keys from before, only to read old messages
 */
const checkKeys = async (userId, current, previous = []) => {
  const fingerprint = await fingerprintOf(current);
  if (userId === account.userId) {
    if (fingerprint !== (await fingerprintOf(account.identity.publicKeys)))
      throw new KeyChangedError();
    return { current, isChanged: false, older: [] };
  }

  const candidates = await Promise.all(
    previous.map(async (keys) => ({ keys, fingerprint: await fingerprintOf(keys) }))
  );
  let known = await read("contacts", contactKey(userId));
  if (!known) {
    known = {
      fingerprint,
      verified: false,
      older: candidates.map((item) => item.fingerprint),
    };
    await write("contacts", contactKey(userId), known);
  }
  // Keys the server calls "older" count only if this device has trusted them.
  const trusted = [known.fingerprint, ...(known.older || [])];
  return {
    current,
    isChanged: known.fingerprint !== fingerprint,
    older: candidates
      .filter((item) => trusted.includes(item.fingerprint))
      .map(({ keys }) => keys),
  };
};

const fetchKeys = async (ids) => {
  const { data } = await axios.post(
    `${server}/api/v1/user/keys`, { ids }, { withCredentials: true }
  );
  return new Map(data.keys.map((entry) => [entry._id, entry]));
};

const loadKeys = async (ids) => {
  const missing = [...new Set(ids)].filter((id) => !directory.has(id));
  if (missing.length) {
    const request = fetchKeys(missing);
    for (const id of missing) {
      const entry = request.then((keys) => {
        const found = keys.get(id);
        return found && checkKeys(id, found.publicKeys, found.previousKeys);
      });
      directory.set(id, entry);
      // Don't remember failures or people without keys.
      const forget = () => directory.get(id) === entry && directory.delete(id);
      entry.then((keys) => keys || forget()).catch(forget);
    }
  }
  const keys = await Promise.all(ids.map((id) => directory.get(id)));
  return new Map(ids.map((id, index) => [id, keys[index]]));
};

/** Loads the keys again next time: of one person, or of everyone. */
export const forgetKeys = (userId) =>
  userId ? directory.delete(userId) : directory.clear();

/** Which of these people have a new key that was not confirmed yet. */
export const findChangedKeys = async (ids) => {
  const keys = await loadKeys(ids);
  return ids.filter((id) => keys.get(id)?.isChanged);
};

/** The user confirms the new key of a person. */
export const trustKeys = async (userId) => {
  const keys = (await loadKeys([userId])).get(userId);
  if (!keys?.isChanged) return;
  const known = await read("contacts", contactKey(userId));
  await write("contacts", contactKey(userId), {
    fingerprint: await fingerprintOf(keys.current),
    verified: false,
    older: [known.fingerprint, ...(known.older || [])],
  });
  forgetKeys(userId);
};

export const getSecurityInfo = async (userId) => {
  const keys = (await loadKeys([userId])).get(userId);
  if (!keys) return null;
  const [mine, theirs, known] = await Promise.all([
    fingerprintOf(account.identity.publicKeys),
    fingerprintOf(keys.current),
    read("contacts", contactKey(userId)),
  ]);
  return {
    code: await securityCode(mine, theirs),
    verified: Boolean(known?.verified) && !keys.isChanged,
  };
};

export const setVerified = async (userId, verified) => {
  if (verified) await trustKeys(userId); // the codes were compared just now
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
  const keys = await loadKeys(members.map(({ _id }) => _id));
  const without = members.filter(({ _id }) => !keys.get(_id));
  if (without.length)
    throw new Error(
      `${without.map(({ name }) => name).join(", ")} must upgrade their Talksy account first`
    );
  const changed = members.filter(({ _id }) => keys.get(_id).isChanged);
  if (changed.length)
    throw new Error(
      `Please confirm the new security code of ${changed.map(({ name }) => name).join(", ")} first`
    );

  return encryptMessage({
    identity: account.identity,
    chatId,
    senderId: account.userId,
    recipients: members.map(({ _id }) => ({ _id, publicKeys: keys.get(_id).current })),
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

/** Tries the keys the sender has had. Only the right one fits the signature. */
const decryptWithAny = async (candidates, message, isChanged) => {
  for (const senderKeys of candidates) {
    try {
      return await decryptMessage({
        identity: account.identity,
        myId: account.userId,
        senderKeys,
        ...message,
      });
    } catch (error) {
      if (!(error instanceof SignatureError)) throw error;
    }
  }
  throw isChanged ? new KeyChangedError() : new SignatureError("No key fits");
};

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
    const keys = (await loadKeys([senderId])).get(senderId);
    if (!keys) return notice("The sender's account no longer exists");

    const body = await decryptWithAny(
      keys.isChanged ? keys.older : [keys.current, ...keys.older],
      { chatId, senderId, envelope },
      keys.isChanged
    );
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
    if (new Date(message.createdAt) < new Date(account?.keysChangedAt ?? 0))
      return notice("Sent before you reset your password, so it can't be read");
    return notice("This message was changed on the way and can't be shown");
  }
};
