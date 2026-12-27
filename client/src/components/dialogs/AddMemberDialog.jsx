import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import React, { useState } from "react";
import { useDispatch } from "react-redux";
import { useAsyncMutation, useErrors } from "../../hooks/hook";
import { useAddGroupMembersMutation, useAvailableFriendsQuery } from "../../redux/api/api";
import { setIsAddMember } from "../../redux/reducers/misc";
import FriendPicker from "../shared/FriendPicker";

const AddMemberDialog = ({ chatId }) => {
  const dispatch = useDispatch();
  const { isLoading, data, isError, error } = useAvailableFriendsQuery(chatId);
  const [addMembers, isAdding] = useAsyncMutation(useAddGroupMembersMutation);
  const [selected, setSelected] = useState([]);

  useErrors([{ isError, error }]);

  const closeHandler = () => dispatch(setIsAddMember(false));

  const submitHandler = async () => {
    const done = await addMembers("Adding members...", { members: selected, chatId });
    if (done) closeHandler();
  };

  return (
    <Dialog open onClose={closeHandler} maxWidth="xs" fullWidth>
      <DialogTitle>Add members</DialogTitle>
      <DialogContent>
        <FriendPicker
          friends={data?.friends}
          isLoading={isLoading}
          selected={selected}
          onChange={setSelected}
          emptyText="All your friends are already in this group."
        />
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button color="inherit" onClick={closeHandler}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={submitHandler}
          disabled={isAdding || !selected.length}
        >
          {selected.length ? `Add ${selected.length}` : "Add"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default AddMemberDialog;
