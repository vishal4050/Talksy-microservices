// Logging in by email or phone, recovery codes, and forgotten passwords.
import axios from "axios";
import { server } from "../constants/config";
import {
  createIdentity,
  createRecoveryCode,
  deriveRecoverySecrets,
  deriveSecrets,
  rewrapBackup,
} from "./keys";

const config = { withCredentials: true };
const url = `${server}/api/v1/user`;

/** The username that belongs to an email, phone number or username. */
export const identify = async (identifier) =>
  (await axios.post(`${url}/identify`, { identifier: identifier.trim() })).data.username;

/**
 * Makes a new code and stores the key backup a second time, encrypted with it.
 * An older code stops working. Returns { code, recoverySetAt }.
 */
export const setUpRecovery = async (username, { loginKey, backupKey }, keyBackup) => {
  const code = createRecoveryCode();
  const recovery = await deriveRecoverySecrets(username, code);
  const { data } = await axios.put(
    `${url}/recovery`,
    {
      password: loginKey,
      recoveryKey: recovery.loginKey,
      recoveryBackup: await rewrapBackup(
        keyBackup, backupKey, recovery.backupKey, username
      ),
    },
    config
  );
  return { code, recoverySetAt: data.recoverySetAt };
};

export const loadKeyBackup = async (loginKey) =>
  (await axios.post(`${url}/backup`, { password: loginKey }, config)).data.keyBackup;

/** Sets a new password with the code. Returns what a login needs. */
export const resetPassword = async (username, code, newPassword) => {
  const recovery = await deriveRecoverySecrets(username, code);
  const recoveryKey = recovery.loginKey;
  const { data: found } = await axios.post(
    `${url}/recover`, { username, recoveryKey }, config
  );
  const next = await deriveSecrets(username, newPassword);
  const { data } = await axios.put(
    `${url}/recover`,
    {
      username,
      recoveryKey,
      newPassword: next.loginKey,
      keyBackup: await rewrapBackup(
        found.recoveryBackup, recovery.backupKey, next.backupKey, username
      ),
    },
    config
  );
  return { ...data, backupKey: next.backupKey };
};

/** Sends a one-time code by email or SMS. */
export const requestResetCode = async (identifier) =>
  (await axios.post(`${url}/forgot`, { identifier: identifier.trim() })).data;

/** Returns { username, resetToken } if the one-time code is right. */
export const verifyResetCode = async (identifier, code) =>
  (await axios.post(`${url}/forgot/verify`, { identifier: identifier.trim(), code })).data;

/**
 * Sets a new password without the recovery code. The private keys can't be
 * opened then, so the account starts with new ones and old messages stay locked.
 */
export const resetWithNewKeys = async ({ username, resetToken }, newPassword) => {
  const { loginKey, backupKey } = await deriveSecrets(username, newPassword);
  const { data } = await axios.put(
    `${url}/reset`,
    { resetToken, newPassword: loginKey, ...(await createIdentity(username, backupKey)) },
    config
  );
  return { ...data, loginKey, backupKey };
};
