import { useFileHandler, useInputValidation } from "6pp";
import {InputAdornment} from "@mui/material"
import { CameraAlt as CameraAltIcon } from "@mui/icons-material";
import { Visibility, VisibilityOff } from '@mui/icons-material';
import {
  Avatar,
  Button,
  Container,
  IconButton,
  Paper,
  Stack,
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
import UpgradeAccount from "../components/auth/UpgradeAccount";

const Login = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpgrade, setIsUpgrade] = useState(false);
  const [showPassword, setShowPassword] = useState(false);


  const toggleLogin = () => setIsLogin((prev) => !prev);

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

  return (
    <div
      style={{
         backgroundImage: bgGradient,
        overflowY:"auto"
   
   
      }}
    >
      <Container
        component={"main"}
        maxWidth="xs"
        sx={{
          height: "100vh",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Paper
          elevation={3}
          sx={{
            padding: 4,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            mt:"2rem"
          }}
        >
          {isUpgrade ? (
            <UpgradeAccount onBack={() => setIsUpgrade(false)} />
          ) : isLogin ? (
            <>
              <Typography variant="h5">Login</Typography>
              <form
                style={{
                  width: "100%",
                  marginTop: "1rem",
                }}
                onSubmit={handleLogin}
              >
                <TextField
                  required
                  fullWidth
                  label="Username"
                  margin="normal"
                  variant="outlined"
                  value={username.value}
                  onChange={username.changeHandler}
                />

                <TextField
                  required
                  fullWidth
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  margin="normal"
                  variant="outlined"
                  value={password.value}
                  onChange={password.changeHandler}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          onClick={togglePasswordVisibility}
                          edge="end"
                          sx={{
                            color: showPassword ? 'primary.main' : 'default',
                          }}
                        >
                          {showPassword ? <VisibilityOff /> : <Visibility />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />

                <Button
                  sx={{
                    marginTop: "1rem",
                  }}
                  variant="contained"
                  color="primary"
                  type="submit"
                  fullWidth
                  disabled={isLoading}
                >
                  Login
                </Button>

                <Typography textAlign={"center"} m={"1rem"}>
                  OR
                </Typography>

                <Button
                  disabled={isLoading}
                  fullWidth
                  variant="text"
                  onClick={toggleLogin}
                >
                  Sign Up Instead
                </Button>
                <Button
                  disabled={isLoading}
                  fullWidth
                  size="small"
                  color="inherit"
                  onClick={() => setIsUpgrade(true)}
                >
                  Account from the old Talksy?
                </Button>
              </form>
            </>
          ) : (
            <>
              <Typography variant="h5" mt={"2rem"}>Sign Up</Typography>
              <form
                style={{
                  width: "100%",
                  marginTop: "1rem",
                  
                }}
                onSubmit={handleSignUp}
              >
                <Stack position={"relative"} width={"10rem"} margin={"auto"}>
                  <Avatar
                    sx={{
                      width: "10rem",
                      height: "10rem",
                      objectFit: "contain",
                    }}
                    src={avatar.preview}
                  />

                  <IconButton
                    sx={{
                      position: "absolute",
                      bottom: "0",
                      right: "0",
                      color: "white",
                      bgcolor: "rgba(0,0,0,0.5)",
                      ":hover": {
                        bgcolor: "rgba(0,0,0,0.7)",
                      },
                    }}
                    component="label"
                  >
                    <>
                      <CameraAltIcon />
                      <VisuallyHiddenInput
                        type="file"
                        onChange={avatar.changeHandler}
                      />
                    </>
                  </IconButton>
                </Stack>

                {avatar.error && (
                  <Typography
                    m={"1rem auto"}
                    width={"fit-content"}
                    display={"block"}
                    color="error"
                    variant="caption"
                  >
                    {avatar.error}
                  </Typography>
                )}

                <TextField
                  required
                  fullWidth
                  label="Name"
                  margin="normal"
                  variant="outlined"
                  value={name.value}
                  onChange={name.changeHandler}
                />

                <TextField
                  required
                  fullWidth
                  label="Bio"
                  margin="normal"
                  variant="outlined"
                  value={bio.value}
                  onChange={bio.changeHandler}
                />
                <TextField
                  required
                  fullWidth
                  label="Username"
                  margin="normal"
                  variant="outlined"
                  value={username.value}
                  onChange={username.changeHandler}
                />

                {username.error && (
                  <Typography color="error" variant="caption">
                    {username.error}
                  </Typography>
                )}

                <TextField
                  required
                  fullWidth
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  margin="normal"
                  variant="outlined"
                  value={password.value}
                  onChange={password.changeHandler}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          onClick={togglePasswordVisibility}
                          edge="end"
                          sx={{
                            color: showPassword ? 'primary.main' : 'default',
                          }}
                        >
                          {showPassword ? <VisibilityOff /> : <Visibility />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
                <Typography variant="caption" color="text.secondary">
                  At least {MIN_PASSWORD} characters. Your password also unlocks
                  your messages. Nobody can reset it, so write it down.
                </Typography>
                <Button
                  sx={{
                    marginTop: "1rem",
                  }}
                  variant="contained"
                  color="primary"
                  type="submit"
                  fullWidth
                  disabled={isLoading}
                >
                  Sign Up
                </Button>

                <Typography textAlign={"center"} m={"1rem"}>
                  OR
                </Typography>

                <Button
                  disabled={isLoading}
                  fullWidth
                  variant="text"
                  onClick={toggleLogin}
                >
                  Login Instead
                </Button>
              </form>
            </>
          )}
        </Paper>
      </Container>
    </div>
  );
};

export default Login;
