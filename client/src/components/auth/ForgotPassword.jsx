import { Alert, Button, Stack, TextField, Typography } from "@mui/material";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { useDispatch } from "react-redux";
import { unlockAccount } from "../../crypto/account";
import { isRecoveryCode, MIN_PASSWORD } from "../../crypto/keys";
import { resetPassword } from "../../crypto/recovery";
import { userExists } from "../../redux/reducers/auth";

const ForgotPassword = ({ initialUsername, onBack }) => {
  const dispatch = useDispatch();
  const [username, setUsername] = useState(initialUsername);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const submitHandler = async (e) => {
    e.preventDefault();
    if (!isRecoveryCode(code)) return toast.error("A recovery code has 24 characters");
    if (password.length < MIN_PASSWORD)
      return toast.error(`New password needs at least ${MIN_PASSWORD} characters`);

    const toastId = toast.loading("Changing password...");
    setIsLoading(true);
    try {
      const data = await resetPassword(username.trim(), code, password);
      await unlockAccount(data.user, data.keyBackup, data.backupKey);
      toast.success(data.message, { id: toastId });
      dispatch(userExists(data.user));
    } catch (error) {
      toast.error(error?.response?.data?.message || error.message, { id: toastId });
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={submitHandler}>
      <Stack spacing={2}>
        <Typography variant="h5" component="h1">
          Forgot your password?
        </Typography>
        <Typography color="text.secondary">
          Enter the recovery code you saved and choose a new password. Your messages stay
          readable, and all your other devices are logged out.
        </Typography>
        <TextField
          required
          label="Username"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <TextField
          required
          label="Recovery code"
          placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
          autoComplete="off"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <TextField
          required
          type="password"
          label="New password"
          autoComplete="new-password"
          helperText={`At least ${MIN_PASSWORD} characters`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" variant="contained" size="large" disabled={isLoading}>
          Change password
        </Button>
        <Button color="inherit" disabled={isLoading} onClick={onBack}>
          Back to login
        </Button>
        <Alert severity="info">
          No recovery code? Then nobody can open the account, not even us, because your
          messages are encrypted with your password.
        </Alert>
      </Stack>
    </form>
  );
};

export default ForgotPassword;
