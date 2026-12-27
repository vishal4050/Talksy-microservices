import {
  Delete as DeleteIcon,
  ExitToApp as ExitToAppIcon,
  Info as InfoIcon,
} from "@mui/icons-material";
import { ListItemIcon, Menu, MenuItem } from "@mui/material";
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAsyncMutation } from "../../hooks/hook";
import { useDeleteChatMutation, useLeaveGroupMutation } from "../../redux/api/api";
import ConfirmDialog from "./ConfirmDialog";

/** The options of one chat, in the sidebar and in the chat itself. menu: { open, anchor, chat }. */
const DeleteChatMenu = ({ menu, onClose, openChatId }) => {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(null);
  const [deleteChat] = useAsyncMutation(useDeleteChatMutation);
  const [leaveGroup] = useAsyncMutation(useLeaveGroupMutation);

  const isGroup = menu.chat?.groupChat;

  const confirmHandler = async () => {
    const { _id, groupChat } = confirming;
    const done = groupChat
      ? await leaveGroup("Leaving group...", _id)
      : await deleteChat("Deleting chat...", _id);
    // Other chats stay open.
    if (done && openChatId === _id) navigate("/");
  };

  return (
    <>
      <Menu open={menu.open} onClose={onClose} anchorEl={menu.anchor}>
        {isGroup && (
          <MenuItem
            onClick={() => {
              onClose();
              navigate(`/groups?group=${menu.chat._id}`);
            }}
          >
            <ListItemIcon>
              <InfoIcon fontSize="small" />
            </ListItemIcon>
            Group details
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            setConfirming(menu.chat);
            onClose();
          }}
        >
          <ListItemIcon>
            {isGroup ? <ExitToAppIcon fontSize="small" /> : <DeleteIcon fontSize="small" />}
          </ListItemIcon>
          {isGroup ? "Leave group" : "Delete chat"}
        </MenuItem>
      </Menu>

      {confirming && (
        <ConfirmDialog
          title={confirming.groupChat ? `Leave ${confirming.name}?` : "Delete this chat?"}
          text={
            confirming.groupChat
              ? "You will no longer get messages from this group."
              : `All messages with ${confirming.name} are deleted for both of you. To chat again, one of you has to send a new friend request.`
          }
          action={confirming.groupChat ? "Leave group" : "Delete chat"}
          onConfirm={confirmHandler}
          onClose={() => setConfirming(null)}
        />
      )}
    </>
  );
};

export default DeleteChatMenu;
