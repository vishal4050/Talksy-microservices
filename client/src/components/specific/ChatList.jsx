import { GroupAdd as GroupAddIcon, PersonAdd as PersonAddIcon } from "@mui/icons-material";
import { Box, Button, Skeleton, Stack, Tab, Tabs, Typography } from "@mui/material";
import React, { useState } from "react";
import { useDispatch } from "react-redux";
import { Link } from "react-router-dom";
import { setIsNewGroup, setIsSearch } from "../../redux/reducers/misc";
import ChatItem from "../shared/ChatItem";
import FilterField from "../shared/FilterField";

/** The sidebar: all chats, or only the groups on the /groups page. */
const ChatList = ({
  chats = [],
  isLoading,
  isGroups,
  selectedId,
  onlineUsers,
  newMessagesAlert,
  onMenu,
}) => {
  const dispatch = useDispatch();
  const [filter, setFilter] = useState("");

  const all = isGroups ? chats.filter(({ groupChat }) => groupChat) : chats;
  const shown = all.filter(({ name }) =>
    name.toLowerCase().includes(filter.trim().toLowerCase())
  );

  return (
    <Stack height="100%" bgcolor="background.paper">
      <Tabs value={isGroups ? 1 : 0} variant="fullWidth" aria-label="Lists">
        <Tab label="Chats" component={Link} to="/" />
        <Tab label="Groups" component={Link} to="/groups" />
      </Tabs>

      <Box p={1.5}>
        <FilterField
          label={isGroups ? "Filter groups" : "Filter chats"}
          value={filter}
          onChange={setFilter}
        />
      </Box>

      <Box component="ul" sx={{ flex: 1, overflowY: "auto", m: 0, px: 1, listStyle: "none" }}>
        {isLoading &&
          [0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} component="li" variant="rounded" height={58} sx={{ mb: 1 }} />
          ))}

        {shown.map((chat) => (
          <ChatItem
            key={chat._id}
            chat={chat}
            to={isGroups ? `/groups?group=${chat._id}` : `/chat/${chat._id}`}
            isSelected={selectedId === chat._id}
            isOnline={!chat.groupChat && chat.members.some((id) => onlineUsers.includes(id))}
            unread={newMessagesAlert.find(({ chatId }) => chatId === chat._id)?.count}
            onMenu={onMenu}
          />
        ))}

        {!isLoading && !shown.length && (
          <Typography component="li" color="text.secondary" textAlign="center" p={2}>
            {all.length
              ? `Nothing matches “${filter}”`
              : isGroups
                ? "You are not in a group yet."
                : "No chats yet. Find someone to talk to."}
          </Typography>
        )}
      </Box>

      <Box p={1.5}>
        {isGroups ? (
          <Button
            fullWidth
            variant="outlined"
            startIcon={<GroupAddIcon />}
            onClick={() => dispatch(setIsNewGroup(true))}
          >
            New group
          </Button>
        ) : (
          <Button
            fullWidth
            variant="outlined"
            startIcon={<PersonAddIcon />}
            onClick={() => dispatch(setIsSearch(true))}
          >
            Find people
          </Button>
        )}
      </Box>
    </Stack>
  );
};

export default ChatList;
