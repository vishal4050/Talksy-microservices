import { Button, TextField, Typography } from "@mui/material";
import axios from "axios";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { useDispatch } from "react-redux";
import { server } from "../../constants/config";
import { unlockAccount } from "../../crypto/account";
import { createIdentity, deriveSecrets, MIN_PASSWORD } from "../../crypto/keys";
import { userExists } from "../../redux/reducers/auth";

const UpgradeAccount = ({ onBack }) => {
  const dispatch = useDispatch();
  const [isLoading, setIsLoading] = useState(false);
  const [form, setForm] = useState({ username: "", oldPassword: "", password: "" });

  const field = (name, label, type = "text") => (
    <TextField
      required
      fullWidth
      margin="normal"
      label={label}
      type={type}
      value={form[name]}
      onChange={(e) => setForm({ ...form, [name]: e.target.value })}
    />
  );

  const submitHandler = async (e) => {
    e.preventDefault();
    const { username, oldPassword, password } = form;
    if (password.length < MIN_PASSWORD)
      return toast.error(`New password needs at least ${MIN_PASSWORD} characters`);
    if (password === oldPassword)
      return toast.error("Please choose a new password, the server knew the old one");

    const toastId = toast.loading("Setting up encryption...");
    setIsLoading(true);
    try {
      const { loginKey, backupKey } = await deriveSecrets(username, password);
      const keys = await createIdentity(username, backupKey);
      const { data } = await axios.post(
        `${server}/api/v1/user/upgrade`,
        { username, oldPassword, password: loginKey, ...keys },
        { withCredentials: true }
      );
      await unlockAccount(data.user, data.keyBackup, backupKey);
      dispatch(userExists(data.user));
      toast.success(data.message, { id: toastId });
    } catch (error) {
      toast.error(error?.response?.data?.message || error.message, { id: toastId });
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={submitHandler} style={{ width: "100%" }}>
      <Typography variant="h5" textAlign="center">
        Upgrade Account
      </Typography>
      <Typography variant="body2" color="text.secondary" mt="1rem">
        Your account gets its own encryption keys. The new password protects them
        and is never sent to the server. Afterwards, set up a recovery code in case you
        forget it.
      </Typography>
      {field("username", "Username")}
      {field("oldPassword", "Old Password", "password")}
      {field("password", "New Password", "password")}
      <Button type="submit" variant="contained" fullWidth disabled={isLoading} sx={{ mt: "1rem" }}>
        Upgrade
      </Button>
      <Button fullWidth disabled={isLoading} onClick={onBack} sx={{ mt: "0.5rem" }}>
        Back to Login
      </Button>
    </form>
  );
};

export default UpgradeAccount;
