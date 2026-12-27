import { ListItem, Stack, Typography } from "@mui/material";
import React from "react";
import AvatarCard from "./AvatarCard";

/** A person in a list. Whatever can be done with them goes in children. */
const UserItem = ({ user, detail, isOnline, children }) => (
  <ListItem sx={{ gap: 1.5, px: 1, py: 1, borderRadius: 1 }}>
    <AvatarCard avatar={[user.avatar]} name={user.name} size={40} isOnline={isOnline} />
    <Stack flex={1} minWidth={0}>
      <Typography noWrap>{user.name}</Typography>
      {detail && (
        <Typography variant="caption" color="text.secondary" noWrap>
          {detail}
        </Typography>
      )}
    </Stack>
    {children}
  </ListItem>
);

export default UserItem;
