import { Box, Button } from "@mui/material";
import React from "react";
import { useDispatch } from "react-redux";
import EmptyState from "../components/shared/EmptyState";
import { setIsNewGroup, setIsSearch } from "../redux/reducers/misc";

const Home = () => {
  const dispatch = useDispatch();
  return (
    <Box bgcolor="background.default" height="100%">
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
  );
};

export default Home;
