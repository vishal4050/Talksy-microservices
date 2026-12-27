import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import axios from "axios";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { server } from "../../constants/config";
import { handleOf } from "../../lib/features";
import { userExists } from "../../redux/reducers/auth";
import UsernameField from "../auth/UsernameField";

const UsernameDialog = ({ onClose }) => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const [username, setUsername] = useState(handleOf(user).slice(1).toLowerCase());
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const submitHandler = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const { data } = await axios.put(
        `${server}/api/v1/user/username`, { username }, { withCredentials: true }
      );
      dispatch(userExists({ ...user, ...data.user }));
      toast.success(data.message);
      onClose();
    } catch (err) {
      setError(err?.response?.data?.message || "Something went wrong");
      setIsLoading(false);
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <form onSubmit={submitHandler}>
        <DialogTitle>Your username</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" pb={2}>
            Others find and recognise you by this name. They never see your email or phone
            number.
          </Typography>
          <UsernameField
            autoFocus
            value={username}
            onChange={(value) => {
              setUsername(value);
              setError("");
            }}
            {...(error && { error: true, helperText: error })}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button color="inherit" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={isLoading}>
            Save
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

export default UsernameDialog;
