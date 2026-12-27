// Account keys. Everything here runs in the browser.
//
// password --Argon2id--> master --HKDF--> login key  (sent to the server)
//                                    \--> backup key (never leaves the browser)
//
// The login key does not reveal the password or the backup key, so the server
// can check a login without being able to open the private keys it stores.
import { argon2id } from "hash-wasm";
import { fromBase64, fromUtf8, randomBytes, sha256, toBase64, utf8 } from "./bytes.js";

export const MIN_PASSWORD = 10;

const ECDH = { name: "ECDH", namedCurve: "P-256" };
const ECDSA = { name: "ECDSA", namedCurve: "P-256" };

/**
 * The name of a new account. It is random: people log in with their email or
 * phone number, and this only has to be different for everyone.
 */
export const createUsername = () =>
  `u${Array.from(randomBytes(12), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;

/** The salt comes from the username, which is different for every account. */
export const deriveSecrets = async (username, password) => {
  const master = await argon2id({
    password: password.normalize("NFKC"),
    salt: await sha256(utf8(`talksy-v2:${username.trim()}`)),
    parallelism: 1,
    iterations: 3,
    memorySize: 64 * 1024, // 64 MiB
    hashLength: 32,
    outputType: "binary",
  });

  const base = await crypto.subtle.importKey("raw", master, "HKDF", false, [
    "deriveBits",
    "deriveKey",
  ]);
  const hkdf = (info) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt: new Uint8Array(32),
    info: utf8(info),
  });

  return {
    loginKey: toBase64(await crypto.subtle.deriveBits(hkdf("talksy-login-v2"), base, 256)),
    backupKey: await crypto.subtle.deriveKey(
      hkdf("talksy-backup-v2"),
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    ),
  };
};

// ---------------------------------------------------------- recovery code
//
// A second way to open the key backup, for a forgotten password. It works like
// the password: the server gets a derived key and never the code itself.

const CODE_LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // no I, L, O, U

/** 24 random characters (120 bits), such as "7K2M-...". */
export const createRecoveryCode = () =>
  Array.from(randomBytes(24), (byte) => CODE_LETTERS[byte % 32])
    .join("")
    .match(/.{4}/g)
    .join("-");

/** Forgives small letters, missing dashes and look-alike characters. */
const normalizeCode = (code) =>
  code
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");

export const isRecoveryCode = (code) => normalizeCode(code).length === 24;

export const deriveRecoverySecrets = (username, code) =>
  deriveSecrets(username, `talksy-recovery-v2:${normalizeCode(code)}`);

const backupContext = (username) => utf8(`talksy-backup-v2:${username.trim()}`);

const sealBackup = async (secret, backupKey, username) => {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: backupContext(username) },
    backupKey,
    utf8(JSON.stringify(secret))
  );
  return { iv: toBase64(iv), ct: toBase64(ct) };
};

const openBackup = async (keyBackup, backupKey, username) =>
  JSON.parse(
    fromUtf8(
      await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: fromBase64(keyBackup.iv),
          additionalData: backupContext(username),
        },
        backupKey,
        fromBase64(keyBackup.ct)
      )
    )
  );

/** New key pairs for a new account, plus the encrypted backup to store. */
export const createIdentity = async (username, backupKey) => {
  const [encryption, signing] = await Promise.all([
    crypto.subtle.generateKey(ECDH, true, ["deriveBits"]),
    crypto.subtle.generateKey(ECDSA, true, ["sign", "verify"]),
  ]);
  const raw = async (key) => toBase64(await crypto.subtle.exportKey("raw", key));
  const pkcs8 = async (key) => toBase64(await crypto.subtle.exportKey("pkcs8", key));

  const publicKeys = {
    encryption: await raw(encryption.publicKey),
    signing: await raw(signing.publicKey),
  };
  const secret = {
    publicKeys,
    encryption: await pkcs8(encryption.privateKey),
    signing: await pkcs8(signing.privateKey),
  };
  return { publicKeys, keyBackup: await sealBackup(secret, backupKey, username) };
};

/**
 * Opens the backup. The returned private keys are not extractable: scripts on
 * the page can use them, but nobody can read or copy them.
 */
export const unlockIdentity = async (keyBackup, backupKey, username) => {
  const secret = await openBackup(keyBackup, backupKey, username);
  return {
    publicKeys: secret.publicKeys,
    encryptionKey: await crypto.subtle.importKey(
      "pkcs8", fromBase64(secret.encryption), ECDH, false, ["deriveBits"]
    ),
    signingKey: await crypto.subtle.importKey(
      "pkcs8", fromBase64(secret.signing), ECDSA, false, ["sign"]
    ),
  };
};

/** Same keys, encrypted for a new password. */
export const rewrapBackup = async (keyBackup, oldKey, newKey, username) =>
  sealBackup(await openBackup(keyBackup, oldKey, username), newKey, username);

export const importEncryptionKey = (publicKeys) =>
  crypto.subtle.importKey("raw", fromBase64(publicKeys.encryption), ECDH, false, []);

export const importSigningKey = (publicKeys) =>
  crypto.subtle.importKey("raw", fromBase64(publicKeys.signing), ECDSA, false, ["verify"]);
