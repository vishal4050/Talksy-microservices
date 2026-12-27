import { Alert, Button, Checkbox, FormControlLabel, Stack, TextField, Typography } from "@mui/material";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { useDispatch } from "react-redux";
import { unlockAccount } from "../../crypto/account";
import { isRecoveryCode, loginIdOf, MIN_PASSWORD } from "../../crypto/keys";
import {
  identify,
  requestResetCode,
  resetPassword,
  resetWithNewKeys,
  setUpRecovery,
  verifyResetCode,
} from "../../crypto/recovery";
import { userExists } from "../../redux/reducers/auth";
import CodeField from "./CodeField";
import NoMailAlert from "./NoMailAlert";
import PasswordField from "./PasswordField";

/**
 * 1. "account": who are you?
 * 2. "code": the one-time code from the email or SMS. The link in the email
 *    starts here with the code filled in.
 * 3. "password": a new password. With the recovery code the old messages stay
 *    readable; without it the account gets new encryption keys.
 * The recovery code alone is enough proof, so it can also be used directly.
 */
const ForgotPassword = ({ initialIdentifier, initialCode = "", onBack, onCreated }) => {
  const dispatch = useDispatch();
  const [step, setStep] = useState(initialCode ? "code" : "account");
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [code, setCode] = useState(initialCode);
  const [isPrinted, setIsPrinted] = useState(false);
  const [proof, setProof] = useState(null); // { loginId, resetToken }
  const [recoveryCode, setRecoveryCode] = useState("");
  const [password, setPassword] = useState("");
  const [isAccepted, setIsAccepted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const run = async (action) => {
    setIsLoading(true);
    try {
      await action();
    } catch (error) {
      toast.error(
        error?.response?.data?.message || error.message || "Something went wrong"
      );
    } finally {
      setIsLoading(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      const answer = await requestResetCode(identifier);
      setIsPrinted(answer.isPrinted);
      if (!answer.isPrinted) toast.success(answer.message);
      setStep("code");
    });

  const verify = () =>
    run(async () => {
      setProof(await verifyResetCode(identifier, code));
      setStep("password");
    });

  const changePassword = () =>
    run(async () => {
      if (password.length < MIN_PASSWORD)
        throw new Error(`New password needs at least ${MIN_PASSWORD} characters`);

      if (recoveryCode.trim() || !proof) {
        if (!isRecoveryCode(recoveryCode))
          throw new Error("A recovery code has 24 characters");
        const loginId = proof?.loginId ?? (await identify(identifier));
        const data = await resetPassword(loginId, recoveryCode, password);
        await unlockAccount(data.user, data.keyBackup, data.backupKey);
        toast.success(data.message);
        dispatch(userExists(data.user));
        return;
      }

      const data = await resetWithNewKeys(proof, password);
      await unlockAccount(data.user, data.keyBackup, data.backupKey);
      toast.success(data.message);
      try {
        const recovery = await setUpRecovery(loginIdOf(data.user), data, data.keyBackup);
        onCreated({
          user: { ...data.user, recoverySetAt: recovery.recoverySetAt },
          code: recovery.code,
        });
      } catch {
        // The home page offers a recovery code again.
        dispatch(userExists(data.user));
      }
    });

  const submitHandler = (e) => {
    e.preventDefault();
    if (step === "account") return sendCode();
    if (step === "code") return verify();
    return changePassword();
  };

  const hasRecoveryCode = Boolean(recoveryCode.trim());

  return (
    <form onSubmit={submitHandler}>
      <Stack spacing={2}>
        <Typography variant="h5" component="h1">
          {step === "code" ? "Enter your code" : "Forgot your password?"}
        </Typography>

        {step === "account" && (
          <>
            <Typography color="text.secondary">
              We send you a one-time code and a link to choose a new password.
            </Typography>
            <TextField
              required
              autoFocus
              label="Email or phone number"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
            <Button type="submit" variant="contained" size="large" disabled={isLoading}>
              Send code
            </Button>
            <Button
              disabled={isLoading || !identifier.trim()}
              onClick={() => setStep("password")}
            >
              Use my recovery code instead
            </Button>
          </>
        )}

        {step === "code" && (
          <>
            {isPrinted ? (
              <NoMailAlert />
            ) : (
              <Typography color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
                If {identifier} has an account, a 6-digit code is on its way. Check your
                spam folder too.
              </Typography>
            )}
            <CodeField autoFocus label="Code" value={code} onChange={setCode} />
            <Button type="submit" variant="contained" size="large" disabled={isLoading}>
              Continue
            </Button>
            <Button disabled={isLoading} onClick={sendCode}>
              Send again
            </Button>
          </>
        )}

        {step === "password" && (
          <>
            <PasswordField
              autoFocus
              label="New password"
              autoComplete="new-password"
              helperText={`At least ${MIN_PASSWORD} characters`}
              value={password}
              onChange={setPassword}
            />
            <TextField
              required={!proof}
              label={proof ? "Recovery code (if you have it)" : "Recovery code"}
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              helperText="With it, your old messages stay readable."
              autoComplete="off"
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
            />
            {proof && !hasRecoveryCode && (
              <Alert severity="warning">
                Your messages are encrypted, and only your old password or the recovery code
                can open them. Without the code you keep your account, friends and groups,
                but you can’t read your old messages any more.
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={isAccepted}
                      onChange={(e) => setIsAccepted(e.target.checked)}
                    />
                  }
                  label="Continue without my old messages"
                />
              </Alert>
            )}
            <Button
              type="submit"
              variant="contained"
              size="large"
              disabled={isLoading || Boolean(proof && !hasRecoveryCode && !isAccepted)}
            >
              {isLoading ? "Changing password..." : "Change password"}
            </Button>
          </>
        )}

        <Button color="inherit" disabled={isLoading} onClick={onBack}>
          Back to login
        </Button>
      </Stack>
    </form>
  );
};

export default ForgotPassword;
