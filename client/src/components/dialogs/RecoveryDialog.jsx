import { Button, Dialog, DialogContent, Stack, TextField, Typography } from "@mui/material";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { deriveSecrets, loginIdOf } from "../../crypto/keys";
import { loadKeyBackup, setUpRecovery } from "../../crypto/recovery";
import { userExists } from "../../redux/reducers/auth";
import RecoveryCode from "../auth/RecoveryCode";

/** For people who are logged in: get a first recovery code, or a new one. */
const RecoveryDialog = ({ onClose }) => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const submitHandler = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const secrets = await deriveSecrets(loginIdOf(user), password);
      const keyBackup = await loadKeyBackup(secrets.loginKey);
      const recovery = await setUpRecovery(loginIdOf(user), secrets, keyBackup);
      setCode(recovery.code);
      dispatch(userExists({ ...user, recoverySetAt: recovery.recoverySetAt }));
    } catch (error) {
      toast.error(
        error?.response?.status === 401
          ? "Password is wrong"
          : error?.response?.data?.message || "Something went wrong"
      );
      setIsLoading(false);
    }
  };

  return (
    // While the code is shown, a stray click must not close the dialog.
    <Dialog open onClose={code ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogContent>
        {code ? (
          <RecoveryCode code={code} onDone={onClose} />
        ) : (
          <form onSubmit={submitHandler}>
            <Stack spacing={2}>
              <Typography variant="h6">Password recovery</Typography>
              <Typography color="text.secondary">
                {user.recoverySetAt
                  ? "You already have a recovery code. If you lost it, get a new one here. The old one then stops working."
                  : "Get a recovery code, so you can get back in if you forget your password."}
              </Typography>
              <TextField
                required
                autoFocus
                type="password"
                label="Your password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button type="submit" variant="contained" disabled={isLoading}>
                {isLoading ? "Creating code..." : "Get recovery code"}
              </Button>
              <Button color="inherit" onClick={onClose}>
                Cancel
              </Button>
            </Stack>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default RecoveryDialog;
