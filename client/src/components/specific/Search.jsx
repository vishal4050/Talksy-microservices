import { Check as CheckIcon, PersonAdd as PersonAddIcon } from "@mui/icons-material";
import { Button, Dialog, DialogContent, DialogTitle, LinearProgress, List, Typography } from "@mui/material";
import React, { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { useAsyncMutation, useErrors } from "../../hooks/hook";
import { handleOf } from "../../lib/features";
import { useSearchUserQuery, useSendFriendRequestMutation } from "../../redux/api/api";
import { setIsSearch } from "../../redux/reducers/misc";
import FilterField from "../shared/FilterField";
import UserItem from "../shared/UserItem";

const MIN_LETTERS = 2;

const Search = () => {
  const dispatch = useDispatch();
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [requested, setRequested] = useState([]);
  const [sendFriendRequest, isSending] = useAsyncMutation(useSendFriendRequestMutation);

  // Search when the typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => setName(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);

  const isTooShort = name.length < MIN_LETTERS;
  // currentData belongs to this name, never to the one searched before.
  const { currentData, isFetching, isError, error } = useSearchUserQuery(name, {
    skip: isTooShort,
    refetchOnMountOrArgChange: true,
  });
  useErrors([{ isError, error }]);
  const users = (!isTooShort && currentData?.users) || [];

  const addFriendHandler = async (userId) => {
    const done = await sendFriendRequest("Sending friend request...", { userId });
    if (done) setRequested((prev) => [...prev, userId]);
  };

  return (
    <Dialog open onClose={() => dispatch(setIsSearch(false))} maxWidth="xs" fullWidth>
      <DialogTitle>Find people</DialogTitle>
      <DialogContent sx={{ minHeight: "18rem" }}>
        <FilterField autoFocus label="Name or @username" value={text} onChange={setText} />
        <LinearProgress sx={{ mt: 1, visibility: isFetching ? "visible" : "hidden" }} />

        <List>
          {users.map((user) => (
            <UserItem user={user} key={user._id} detail={handleOf(user)}>
              {requested.includes(user._id) ? (
                <Button size="small" disabled startIcon={<CheckIcon />}>
                  Requested
                </Button>
              ) : (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<PersonAddIcon />}
                  disabled={isSending}
                  onClick={() => addFriendHandler(user._id)}
                >
                  Add
                </Button>
              )}
            </UserItem>
          ))}
        </List>

        {!users.length && !isFetching && (
          <Typography color="text.secondary" textAlign="center">
            {isTooShort
              ? "Type at least 2 letters of a name."
              : `Nobody new found for “${name}”. People you already chat with are not listed.`}
          </Typography>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default Search;
