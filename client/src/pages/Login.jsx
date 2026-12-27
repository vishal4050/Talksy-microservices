import { useFileHandler, useInputValidation } from "6pp";
import {
  CameraAlt as CameraAltIcon,
  Visibility,
  VisibilityOff,
} from "@mui/icons-material";
import {
  Avatar,
  Box,
  Button,
  IconButton,
  InputAdornment,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import axios from "axios";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { useDispatch } from "react-redux";
import { VisuallyHiddenInput } from "../components/styles/StyledComponents";
import { bgGradient } from "../constants/color";
import { server } from "../constants/config";
import { userExists } from "../redux/reducers/auth";
import { usernameValidator } from "../utils/validators";
import { unlockAccount } from "../crypto/account";
import { createIdentity, deriveSecrets, MIN_PASSWORD } from "../crypto/keys";
import { cleanAvatar } from "../utils/avatar";
import Logo from "../components/shared/Logo";
import ForgotPassword from "../components/auth/ForgotPassword";
import RecoveryCode from "../components/auth/RecoveryCode";
import UpgradeAccount from "../components/auth/UpgradeAccount";
import { setUpRecovery } from "../crypto/recovery";

const Login = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpgrade, setIsUpgrade] = useState(false);
  const [isForgot, setIsForgot] = useState(false);
  const [created, setCreated] = useState(null); // new account: { user, code }
  const [showPassword, setShowPassword] = useState(false);

  const name = useInputValidation("");
  const bio = useInputValidation("");
  const username = useInputValidation("", usernameValidator);
  const password = useInputValidation("");

  const avatar = useFileHandler("single");

  const dispatch = useDispatch();

  const handleLogin = async (e) => {
    e.preventDefault();

    const toastId = toast.loading("Logging In...");

    setIsLoading(true);

    try {
      // The password stays in the browser, see crypto/keys.js.
      const { loginKey, backupKey } = await deriveSecrets(
        username.value,
        password.value
      );
      const { data } = await axios.post(
        `${server}/api/v1/user/login`,
        { username: username.value, password: loginKey },
        { withCredentials: true }
      );
      await unlockAccount(data.user, data.keyBackup, backupKey);
      dispatch(userExists(data.user));
      toast.success(data.message, {
        id: toastId,
      });
    } catch (error) {
      toast.error(error?.response?.data?.message || error.message || "Something Went Wrong", {
        id: toastId,
      });
    } finally {
      setIsLoading(false);
    }
  };
  const togglePasswordVisibility = () => {
    setShowPassword(!showPassword);
  };
  const handleSignUp = async (e) => {
    e.preventDefault();

    if (!avatar.file) return toast.error("Please choose a profile picture");
    if (password.value.length < MIN_PASSWORD)
      return toast.error(`Password needs at least ${MIN_PASSWORD} characters`);

    const toastId = toast.loading("Signing Up...");
    setIsLoading(true);

    try {
      const { loginKey, backupKey } = await deriveSecrets(
        username.value,
        password.value
      );
      const { publicKeys, keyBackup } = await createIdentity(
        username.value,
        backupKey
      );

      const formData = new FormData();
      formData.append("avatar", await cleanAvatar(avatar.file), "avatar.jpg");
      formData.append("name", name.value);
      formData.append("bio", bio.value);
      formData.append("username", username.value);
      formData.append("password", loginKey);
      formData.append("publicKeys", JSON.stringify(publicKeys));
      formData.append("keyBackup", JSON.stringify(keyBackup));

      const { data } = await axios.post(
        `${server}/api/v1/user/new`,
        formData,
        { withCredentials: true }
      );
      await unlockAccount(data.user, data.keyBackup, backupKey);
      toast.success(data.message, {
        id: toastId,
      });

      try {
        const { code, recoverySetAt } = await setUpRecovery(
          data.user.username,
          { loginKey, backupKey },
          data.keyBackup
        );
        setCreated({ user: { ...data.user, recoverySetAt }, code });
      } catch {
        // The account works without a code. The home page offers it again.
        dispatch(userExists(data.user));
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || error.message || "Something Went Wrong", {
        id: toastId,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const fields = (
    <>
      <TextField
        required
        fullWidth
        label="Username"
        autoComplete="username"
        value={username.value}
        onChange={username.changeHandler}
        error={!isLogin && Boolean(username.error)}
        helperText={!isLogin && username.error}
      />
      <TextField
        required
        fullWidth
        label="Password"
        type={showPassword ? "text" : "password"}
        autoComplete={isLogin ? "current-password" : "new-password"}
        value={password.value}
        onChange={password.changeHandler}
        helperText={
          !isLogin &&
          `At least ${MIN_PASSWORD} characters. It also unlocks your messages.`
        }
        InputProps={{
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                onClick={togglePasswordVisibility}
                edge="end"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <VisibilityOff /> : <Visibility />}
              </IconButton>
            </InputAdornment>
          ),
        }}
      />
    </>
  );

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
          {created ? (
            <RecoveryCode
              code={created.code}
              onDone={() => dispatch(userExists(created.user))}
            />
          ) : isForgot ? (
            <ForgotPassword
              initialUsername={username.value}
              onBack={() => setIsForgot(false)}
            />
          ) : isUpgrade ? (
            <UpgradeAccount onBack={() => setIsUpgrade(false)} />
          ) : (
            <>
              <Tabs
                value={isLogin ? 0 : 1}
                onChange={(_e, tab) => setIsLogin(tab === 0)}
                variant="fullWidth"
                sx={{ mb: 3 }}
              >
                <Tab label="Log in" disabled={isLoading} />
                <Tab label="Sign up" disabled={isLoading} />
              </Tabs>

              <form onSubmit={isLogin ? handleLogin : handleSignUp}>
                <Stack spacing={2}>
                  {!isLogin && (
                    <>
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
                        value={name.value}
                        onChange={name.changeHandler}
                      />
                      <TextField
                        required
                        fullWidth
                        label="Bio"
                        value={bio.value}
                        onChange={bio.changeHandler}
                      />
                    </>
                  )}
                  {fields}
                  <Button type="submit" variant="contained" size="large" disabled={isLoading}>
                    {isLogin ? "Log in" : "Sign up"}
                  </Button>
                  {isLogin && (
                    <Button disabled={isLoading} onClick={() => setIsForgot(true)}>
                      Forgot password?
                    </Button>
                  )}
                  {isLogin && (
                    <Button
                      size="small"
                      color="inherit"
                      disabled={isLoading}
                      onClick={() => setIsUpgrade(true)}
                    >
                      Account from the old Talksy?
                    </Button>
                  )}
                </Stack>
              </form>
            </>
          )}
        </Box>
      </Stack>
    </Box>
  );
};

export default Login;
