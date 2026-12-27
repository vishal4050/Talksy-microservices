import { Button, Dialog, DialogContent, DialogTitle, Typography } from "@mui/material";
import axios from "axios";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { server } from "../../constants/config";
import { createLoginId, deriveSecrets, loginIdOf, rewrapBackup } from "../../crypto/keys";
import { loadKeyBackup, setUpRecovery } from "../../crypto/recovery";
import { userExists } from "../../redux/reducers/auth";
import ContactForm from "../auth/ContactForm";
import PasswordField from "../auth/PasswordField";
import RecoveryCode from "../auth/RecoveryCode";

const config = { withCredentials: true };

/**
 * The same keys under a random login ID. Older accounts used their username, and
 * then anyone could find out which username belongs to an email address.
 */
const moveToRandomId = async (user, password, old) => {
  const loginId = createLoginId();
  const next = await deriveSecrets(loginId, password);
  const keyBackup = await rewrapBackup(
    await loadKeyBackup(old.loginKey), old.backupKey, next.backupKey, loginIdOf(user), loginId
  );
  return { loginId, ...next, keyBackup };
};

/** Add or change the email address and phone number of this account. */
const ContactDialog = ({ onClose }) => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState(""); // a new recovery code

  const sendCodes = async (contact) =>
    (await axios.post(`${server}/api/v1/user/contact-code`, contact, config)).data;

  const submitHandler = async (contact) => {
    const secrets = await deriveSecrets(loginIdOf(user), password);
    try {
      const moved =
        !/^u[0-9a-f]{24}$/.test(loginIdOf(user)) &&
        (await moveToRandomId(user, password, secrets));
      const { data } = await axios.put(
        `${server}/api/v1/user/contact`,
        {
          ...contact,
          password: secrets.loginKey,
          ...(moved && {
            newLogin: {
              loginId: moved.loginId,
              password: moved.loginKey,
              keyBackup: moved.keyBackup,
            },
          }),
        },
        config
      );
      toast.success(data.message);
      const saved = { ...user, ...data.contact };

      // The old recovery code belonged to the old login ID.
      if (moved && user.recoverySetAt) {
        saved.recoverySetAt = undefined;
        try {
          const recovery = await setUpRecovery(moved.loginId, moved, moved.keyBackup);
          saved.recoverySetAt = recovery.recoverySetAt;
          setCode(recovery.code);
          return;
        } catch {
          // The home page offers a new code.
        } finally {
          dispatch(userExists(saved));
        }
      } else dispatch(userExists(saved));
      onClose();
    } catch (error) {
      if (error?.response?.status === 401)
        throw new Error("Password is wrong. Go back to change it.");
      throw error;
    }
  };

  if (code)
    return (
      <Dialog open maxWidth="xs" fullWidth>
        <DialogContent>
          <Typography pb={2}>
            Your old recovery code no longer works. This one replaces it.
          </Typography>
          <RecoveryCode code={code} onDone={onClose} />
        </DialogContent>
      </Dialog>
    );

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Email and phone number</DialogTitle>
      <DialogContent>
        <Typography color="text.secondary" pb={2}>
          Only to check your account, to log in and to reset a forgotten password. Nobody else
          sees them. Once they are saved, log in with them instead of your username.
        </Typography>
        <ContactForm
          initialEmail={user.email}
          initialPhone={user.phone}
          sendCodes={sendCodes}
          onSubmit={submitHandler}
          submitLabel="Save"
        >
          <PasswordField
            label="Your password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
          />
        </ContactForm>
        <Button fullWidth color="inherit" onClick={onClose} sx={{ mt: 1 }}>
          Cancel
        </Button>
      </DialogContent>
    </Dialog>
  );
};

export default ContactDialog;
