import { useFileHandler } from "6pp";
import { CameraAlt as CameraAltIcon } from "@mui/icons-material";
import { Avatar, Button, Stack, TextField, Typography } from "@mui/material";
import axios from "axios";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { useDispatch } from "react-redux";
import { server } from "../../constants/config";
import { unlockAccount } from "../../crypto/account";
import {
  createIdentity,
  createLoginId,
  deriveSecrets,
  MIN_PASSWORD,
} from "../../crypto/keys";
import { setUpRecovery } from "../../crypto/recovery";
import { userExists } from "../../redux/reducers/auth";
import { cleanAvatar } from "../../utils/avatar";
import { VisuallyHiddenInput } from "../styles/StyledComponents";
import ContactForm from "./ContactForm";
import PasswordField from "./PasswordField";
import UsernameField from "./UsernameField";

/** onCreated({ user, code }) gets the new account and its recovery code. */
const SignUp = ({ onCreated }) => {
  const dispatch = useDispatch();
  const avatar = useFileHandler("single");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [password, setPassword] = useState("");

  const check = () => {
    if (!avatar.file) return "Please choose a profile picture";
    if (password.length < MIN_PASSWORD)
      return `Password needs at least ${MIN_PASSWORD} characters`;
  };

  const sendCodes = async (contact) =>
    (await axios.post(`${server}/api/v1/user/signup-code`, { username, ...contact })).data;

  const submitHandler = async (contact) => {
    // The password stays in the browser, see crypto/keys.js.
    const loginId = createLoginId();
    const { loginKey, backupKey } = await deriveSecrets(loginId, password);
    const { publicKeys, keyBackup } = await createIdentity(loginId, backupKey);

    const formData = new FormData();
    formData.append("avatar", await cleanAvatar(avatar.file), "avatar.jpg");
    const fields = {
      name,
      bio,
      username,
      loginId,
      ...contact,
      password: loginKey,
      publicKeys: JSON.stringify(publicKeys),
      keyBackup: JSON.stringify(keyBackup),
    };
    Object.entries(fields).forEach(([key, value]) => formData.append(key, value));

    const { data } = await axios.post(`${server}/api/v1/user/new`, formData, {
      withCredentials: true,
    });
    await unlockAccount(data.user, data.keyBackup, backupKey);
    toast.success("Welcome to Talksy");

    try {
      const { code, recoverySetAt } = await setUpRecovery(
        loginId, { loginKey, backupKey }, data.keyBackup
      );
      onCreated({ user: { ...data.user, recoverySetAt }, code });
    } catch {
      // The account works without a code. The home page offers it again.
      dispatch(userExists(data.user));
    }
  };

  return (
    <ContactForm
      check={check}
      sendCodes={sendCodes}
      onSubmit={submitHandler}
      submitLabel="Create account"
    >
      <Stack direction="row" alignItems="center" spacing={2}>
        <Avatar src={avatar.preview} sx={{ width: 80, height: 80 }} />
        <Button component="label" variant="outlined" startIcon={<CameraAltIcon />}>
          {avatar.file ? "Change picture" : "Choose picture"}
          <VisuallyHiddenInput
            type="file"
            accept="image/*"
            onChange={avatar.changeHandler}
          />
        </Button>
      </Stack>
      {avatar.error && (
        <Typography color="error" variant="caption">
          {avatar.error}
        </Typography>
      )}
      <TextField
        required
        fullWidth
        label="Name"
        autoComplete="name"
        inputProps={{ maxLength: 50 }}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <UsernameField value={username} onChange={setUsername} />
      <TextField
        required
        fullWidth
        label="Bio"
        inputProps={{ maxLength: 300 }}
        value={bio}
        onChange={(e) => setBio(e.target.value)}
      />
      <PasswordField
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        helperText={`At least ${MIN_PASSWORD} characters. It also unlocks your messages.`}
      />
    </ContactForm>
  );
};

export default SignUp;
