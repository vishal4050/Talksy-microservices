import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import React, { useState } from "react";
import { useDispatch } from "react-redux";
import { useAsyncMutation, useErrors } from "../../hooks/hook";
import { useAvailableFriendsQuery, useNewGroupMutation } from "../../redux/api/api";
import { setIsNewGroup } from "../../redux/reducers/misc";
import FriendPicker from "../shared/FriendPicker";

const MIN_FRIENDS = 2; // you are the third member
const MAX_NAME = 110;

const NewGroup = () => {
  const dispatch = useDispatch();
  const { isError, isLoading, error, data } = useAvailableFriendsQuery();
  const [newGroup, isCreating] = useAsyncMutation(useNewGroupMutation);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState([]);

  useErrors([{ isError, error }]);

  const closeHandler = () => dispatch(setIsNewGroup(false));

  const submitHandler = async (e) => {
    e.preventDefault();
    const done = await newGroup("Creating group...", { name: name.trim(), members: selected });
    if (done) closeHandler();
  };

  const missing = MIN_FRIENDS - selected.length;

  return (
    <Dialog open onClose={closeHandler} maxWidth="xs" fullWidth>
      <form onSubmit={submitHandler}>
        <DialogTitle>New group</DialogTitle>
        <DialogContent>
          <Stack spacing={2} pt={1}>
            <TextField
              autoFocus
              label="Group name"
              value={name}
              inputProps={{ maxLength: MAX_NAME }}
              onChange={(e) => setName(e.target.value)}
            />
            <FriendPicker
              friends={data?.friends}
              isLoading={isLoading}
              selected={selected}
              onChange={setSelected}
              emptyText="You need at least two friends to start a group. Find people first."
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Typography variant="caption" color="text.secondary" flex={1} pl={1}>
            {missing > 0
              ? `Pick ${missing} more ${missing === 1 ? "friend" : "friends"}`
              : `${selected.length + 1} members, including you`}
          </Typography>
          <Button color="inherit" onClick={closeHandler}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={isCreating || missing > 0 || !name.trim()}
          >
            Create
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

export default NewGroup;
