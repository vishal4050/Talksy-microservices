import { Box, Button, Stack, Tab, Tabs, TextField, Typography } from "@mui/material";
import axios from "axios";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { useDispatch } from "react-redux";
import ForgotPassword from "../components/auth/ForgotPassword";
import PasswordField from "../components/auth/PasswordField";
import RecoveryCode from "../components/auth/RecoveryCode";
import SignUp from "../components/auth/SignUp";
import UpgradeAccount from "../components/auth/UpgradeAccount";
import Logo from "../components/shared/Logo";
import { bgGradient } from "../constants/color";
import { server } from "../constants/config";
import { unlockAccount } from "../crypto/account";
import { deriveSecrets } from "../crypto/keys";
import { identify } from "../crypto/recovery";
import { userExists } from "../redux/reducers/auth";

/** The link in the email: /login#reset=<email>&code=<code> */
const readResetLink = () => {
  const params = new URLSearchParams(window.location.hash.slice(1));
  return params.has("reset")
    ? { identifier: params.get("reset"), code: params.get("code") || "" }
    : null;
};

const Login = () => {
  const dispatch = useDispatch();
  const [link] = useState(readResetLink);
  const [view, setView] = useState(link ? "forgot" : "login"); // signup, upgrade
  const [created, setCreated] = useState(null); // { user, code }
  const [identifier, setIdentifier] = useState(link?.identifier ?? "");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const showLogin = () => {
    // Drops the code of the reset link from the address bar.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    setView("login");
  };

  const loginHandler = async (e) => {
    e.preventDefault();
    const toastId = toast.loading("Logging in...");
    setIsLoading(true);
    try {
      const loginId = await identify(identifier);
      // The password stays in the browser, see crypto/keys.js.
      const { loginKey, backupKey } = await deriveSecrets(loginId, password);
      const { data } = await axios.post(
        `${server}/api/v1/user/login`,
        { loginId, password: loginKey },
        { withCredentials: true }
      );
      await unlockAccount(data.user, data.keyBackup, backupKey);
      dispatch(userExists(data.user));
      toast.success(data.message, { id: toastId });
    } catch (error) {
      toast.error(
        error?.response?.data?.message || error.message || "Something went wrong",
        { id: toastId }
      );
      setIsLoading(false);
    }
  };

  const loginForm = (
    <form onSubmit={loginHandler}>
      <Stack spacing={2}>
        <TextField
          required
          fullWidth
          label="Email or phone number"
          helperText="No email on your account yet? Use your username."
          autoComplete="username"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
        <PasswordField
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
        <Button type="submit" variant="contained" size="large" disabled={isLoading}>
          Log in
        </Button>
        <Button disabled={isLoading} onClick={() => setView("forgot")}>
          Forgot password?
        </Button>
        <Button
          size="small"
          color="inherit"
          disabled={isLoading}
          onClick={() => setView("upgrade")}
        >
          Account from the old Talksy?
        </Button>
      </Stack>
    </form>
  );

  const content = () => {
    if (created)
      return (
        <RecoveryCode
          code={created.code}
          onDone={() => dispatch(userExists(created.user))}
        />
      );
    if (view === "forgot")
      return (
        <ForgotPassword
          initialIdentifier={identifier}
          initialCode={link?.code}
          onBack={showLogin}
          onCreated={setCreated}
        />
      );
    if (view === "upgrade") return <UpgradeAccount onBack={showLogin} />;
    return (
      <>
        <Tabs
          value={view}
          onChange={(_e, tab) => setView(tab)}
          variant="fullWidth"
          sx={{ mb: 3 }}
        >
          <Tab value="login" label="Log in" disabled={isLoading} />
          <Tab value="signup" label="Sign up" disabled={isLoading} />
        </Tabs>
        {view === "login" ? loginForm : <SignUp onCreated={setCreated} />}
      </>
    );
  };

  return (
    <Box
      component="main"
      sx={{
        minHeight: "100dvh",
        display: "grid",
        gridTemplateColumns: { md: "1fr 1fr" },
        gridTemplateRows: { xs: "auto 1fr", md: "1fr" },
      }}
    >
      <Stack
        justifyContent="center"
        spacing={2}
        sx={{ backgroundImage: bgGradient, color: "white", p: { xs: 3, md: 8 } }}
      >
        <Logo size={44} />
        <Typography
          sx={{ display: { xs: "none", md: "block" }, fontSize: "1.25rem", maxWidth: "26rem" }}
        >
          Chat with friends and groups. Only the people in a chat can read it.
        </Typography>
      </Stack>

      <Stack alignItems="center" justifyContent="center" p={3} bgcolor="background.paper">
        <Box width="100%" maxWidth="24rem">
          {content()}
        </Box>
      </Stack>
    </Box>
  );
};

export default Login;
