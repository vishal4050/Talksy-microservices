import { MoreVert as MoreIcon } from "@mui/icons-material";
import { Badge, Box, IconButton, ListItemButton, Typography } from "@mui/material";
import React, { memo } from "react";
import { Link } from "react-router-dom";
import AvatarCard from "./AvatarCard";

const ChatItem = ({ chat, to, isSelected, isOnline, unread = 0, onMenu }) => {
  const { name, avatar, groupChat, members } = chat;
  const detail = unread
    ? `${unread} new ${unread === 1 ? "message" : "messages"}`
    : groupChat
      ? `${members.length + 1} members`
      : isOnline
        ? "Online"
        : "Offline";

  return (
    <Box
      component="li"
      sx={{
        position: "relative",
        "& .chat-menu": { opacity: { md: 0 } },
        "&:hover .chat-menu, & .chat-menu:focus-visible": { opacity: 1 },
      }}
    >
      <ListItemButton
        component={Link}
        to={to}
        selected={isSelected}
        aria-current={isSelected ? "page" : undefined}
        onContextMenu={(e) => onMenu(e, chat)}
        sx={{ gap: 1.5, borderRadius: 1, py: 1, pr: 6 }}
      >
        <AvatarCard avatar={avatar} name={name} isOnline={isOnline} size={46} />
        <Box minWidth={0} flex={1}>
          <Typography noWrap fontWeight={unread || isSelected ? 700 : 500}>
            {name}
          </Typography>
          <Typography
            noWrap
            variant="body2"
            color={unread ? "primary" : "text.secondary"}
            fontWeight={unread ? 600 : 400}
          >
            {detail}
          </Typography>
        </Box>
        <Badge badgeContent={unread} color="primary" sx={{ mr: 1 }} />
      </ListItemButton>
      <IconButton
        className="chat-menu"
        size="small"
        aria-label={`Options for ${name}`}
        onClick={(e) => onMenu(e, chat)}
        sx={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)" }}
      >
        <MoreIcon fontSize="small" />
      </IconButton>
    </Box>
  );
};

export default memo(ChatItem);
