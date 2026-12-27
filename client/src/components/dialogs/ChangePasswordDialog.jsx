import { Button, Dialog, DialogTitle, Stack, TextField, Typography } from "@mui/material";
import axios from "axios";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { useSelector } from "react-redux";
import { server } from "../../constants/config";
import { deriveSecrets, loginIdOf, MIN_PASSWORD, rewrapBackup } from "../../crypto/keys";

const ChangePasswordDialog = ({ onClose }) => {
  const loginId = useSelector((state) => loginIdOf(state.auth.user));
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const submitHandler = async (e) => {
    e.preventDefault();
    if (next.length < MIN_PASSWORD)
      return toast.error(`New password needs at least ${MIN_PASSWORD} characters`);

    const toastId = toast.loading("Changing password...");
    setIsLoading(true);
    try {
      const config = { withCredentials: true };
      const before = await deriveSecrets(loginId, current);
      const after = await deriveSecrets(loginId, next);

      const { data: backup } = await axios.post(
        `${server}/api/v1/user/backup`, { password: before.loginKey }, config
      );
      const { data } = await axios.put(
        `${server}/api/v1/user/password`,
        {
          password: before.loginKey,
          newPassword: after.loginKey,
          keyBackup: await rewrapBackup(
            backup.keyBackup, before.backupKey, after.backupKey, loginId
          ),
        },
        config
      );
      toast.success(data.message, { id: toastId });
      onClose();
    } catch (error) {
      const message =
        error?.response?.status === 401
          ? "Current password is wrong"
          : error?.response?.data?.message;
      toast.error(message || "Something went wrong", { id: toastId });
      setIsLoading(false);
    }
  };

  return (
    <Dialog open onClose={onClose}>
      <form onSubmit={submitHandler}>
        <Stack p="2rem" spacing="1rem" maxWidth="25rem">
          <DialogTitle textAlign="center">Change Password</DialogTitle>
          <TextField
            required
            type="password"
            label="Current Password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <TextField
            required
            type="password"
            label="New Password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
          <Typography variant="caption" color="text.secondary">
            Your other devices will be logged out. If you have a recovery code, it
            keeps working.
          </Typography>
          <Button type="submit" variant="contained" disabled={isLoading}>
            Change Password
          </Button>
        </Stack>
      </form>
    </Dialog>
  );
};

export default ChangePasswordDialog;
