// End-to-end encryption of messages and files.
//
// Each message gets a random AES-256-GCM key. That key is wrapped separately
// for every member with a secret only the sender and that member can compute
// (ECDH P-256 + HKDF). The sender signs the whole envelope (ECDSA P-256).
//
// Chat, sender and message ID are part of what is encrypted and signed, so the
// server cannot move a message to another chat or show it as someone else's.
import {
  concat,
  fromBase64,
  fromUtf8,
  randomBytes,
  sha256,
  toBase64,
  utf8,
} from "./bytes.js";
import { importEncryptionKey, importSigningKey } from "./keys.js";

const SIGNATURE = { name: "ECDSA", hash: "SHA-256" };

const importAes = (raw, usage) =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", false, [usage]);

const contextOf = (chatId, senderId, mid) =>
  utf8(JSON.stringify(["talksy-message-v2", chatId, senderId, mid]));

const signedBytes = ({ mid, iv, ct, keys }, chatId, senderId) =>
  utf8(
    JSON.stringify([
      "talksy-signature-v2",
      chatId,
      senderId,
      mid,
      iv,
      ct,
      Object.entries(keys).sort(([a], [b]) => (a < b ? -1 : 1)),
    ])
  );

const wrappingKey = async (privateKey, publicKeys, context, recipientId, usage) => {
  const shared = await crypto.subtle.deriveBits(
    { name: "ECDH", public: await importEncryptionKey(publicKeys) },
    privateKey,
    256
  );
  const base = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: await sha256(context),
      info: utf8(`talksy-wrap-v2:${recipientId}`),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    [usage]
  );
};

/**
 * recipients: [{ _id, publicKeys }], including the sender.
 * body: { text, files }. Returns the string that is sent to the server.
 * mid: only for an edit, the ID of the message it replaces.
 */
export const encryptMessage = async ({
  identity, chatId, senderId, recipients, body, mid = toBase64(randomBytes(16)),
}) => {
  const iv = randomBytes(12);
  const messageKey = randomBytes(32);
  const context = contextOf(chatId, senderId, mid);

  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: context },
    await importAes(messageKey, "encrypt"),
    utf8(JSON.stringify(body))
  );

  const wrapped = await Promise.all(
    recipients.map(async ({ _id, publicKeys }) => {
      const key = await wrappingKey(
        identity.encryptionKey, publicKeys, context, _id, "encrypt"
      );
      const keyIv = randomBytes(12);
      const sealed = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: keyIv }, key, messageKey
      );
      return [_id, toBase64(concat(keyIv, new Uint8Array(sealed)))];
    })
  );

  const envelope = {
    v: 2,
    mid,
    iv: toBase64(iv),
    ct: toBase64(ct),
    keys: Object.fromEntries(wrapped),
  };
  const signature = await crypto.subtle.sign(
    SIGNATURE, identity.signingKey, signedBytes(envelope, chatId, senderId)
  );
  return JSON.stringify({ ...envelope, sig: toBase64(signature) });
};

export const parseEnvelope = (content) => {
  try {
    const envelope = JSON.parse(content);
    return envelope?.v === 2 && envelope.keys ? envelope : null;
  } catch {
    return null;
  }
};

export class NotForMeError extends Error {}
export class SignatureError extends Error {}

/** Checks the signature first, then decrypts. Throws if anything was changed. */
export const decryptMessage = async ({
  identity, myId, chatId, senderId, senderKeys, envelope,
}) => {
  const genuine = await crypto.subtle.verify(
    SIGNATURE,
    await importSigningKey(senderKeys),
    fromBase64(envelope.sig),
    signedBytes(envelope, chatId, senderId)
  );
  if (!genuine) throw new SignatureError("Signature is not valid");
  if (!Object.hasOwn(envelope.keys, myId)) throw new NotForMeError();

  const context = contextOf(chatId, senderId, envelope.mid);
  const wrapped = fromBase64(envelope.keys[myId]);
  const key = await wrappingKey(
    identity.encryptionKey, senderKeys, context, myId, "decrypt"
  );
  const messageKey = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: wrapped.slice(0, 12) }, key, wrapped.slice(12)
  );
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(envelope.iv), additionalData: context },
    await importAes(messageKey, "decrypt"),
    fromBase64(envelope.ct)
  );
  return JSON.parse(fromUtf8(plain));
};

// ------------------------------------------------------------------ files

/** Each file gets its own key. `info` goes inside the encrypted message. */
export const encryptFile = async (file) => {
  const rawKey = randomBytes(32);
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await importAes(rawKey, "encrypt"),
    await file.arrayBuffer()
  );
  return {
    blob: new Blob([ct]),
    info: {
      name: file.name,
      type: file.type,
      size: file.size,
      key: toBase64(rawKey),
      iv: toBase64(iv),
    },
  };
};

export const decryptFile = async (data, { key, iv }) =>
  crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(iv) },
    await importAes(fromBase64(key), "decrypt"),
    data
  );
