import { Alert, Box, Button, Stack } from "@mui/material";
import React from "react";
import { useDispatch } from "react-redux";
import { useOutletContext } from "react-router-dom";
import EmptyState from "../components/shared/EmptyState";
import { handleOf } from "../lib/features";
import {
  setIsContact,
  setIsNewGroup,
  setIsRecovery,
  setIsSearch,
  setIsUsername,
} from "../redux/reducers/misc";

const Home = () => {
  const dispatch = useDispatch();
  const { user } = useOutletContext();
  return (
    <Stack bgcolor="background.default" height="100%">
      {!handleOf(user) && (
        <Alert
          severity="warning"
          sx={{ m: 2, mb: 0 }}
          action={
            <Button color="inherit" onClick={() => dispatch(setIsUsername(true))}>
              Choose
            </Button>
          }
        >
          Choose a username, so friends can find you without your email or phone number.
        </Alert>
      )}
      {!user.email && (
        <Alert
          severity="warning"
          sx={{ m: 2, mb: 0 }}
          action={
            <Button color="inherit" onClick={() => dispatch(setIsContact(true))}>
              Add
            </Button>
          }
        >
          Add your email and phone number to log in with them and to reset a forgotten
          password. Nobody else sees them.
        </Alert>
      )}
      {!user.recoverySetAt && (
        <Alert
          severity="warning"
          sx={{ m: 2, mb: 0 }}
          action={
            <Button color="inherit" onClick={() => dispatch(setIsRecovery(true))}>
              Set up
            </Button>
          }
        >
          You have no recovery code. Without one, a forgotten password means losing your old
          messages.
        </Alert>
      )}
      <Box flex={1} minHeight={0}>
        <EmptyState
          title="Pick a chat to start"
          text="Your messages and files are end-to-end encrypted. Only the people in a chat can read them."
        >
          <Button variant="contained" onClick={() => dispatch(setIsSearch(true))}>
            Find people
          </Button>
          <Button variant="outlined" onClick={() => dispatch(setIsNewGroup(true))}>
            New group
          </Button>
        </EmptyState>
      </Box>
    </Stack>
  );
};

export default Home;
