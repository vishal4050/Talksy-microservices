// Setting up a recovery code, and using it after a forgotten password.
import axios from "axios";
import { server } from "../constants/config";
import {
  createRecoveryCode,
  deriveRecoverySecrets,
  deriveSecrets,
  rewrapBackup,
} from "./keys";

const config = { withCredentials: true };
const url = `${server}/api/v1/user`;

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
