import {
  ContentCopy as CopyIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
} from "@mui/icons-material";
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  ListItemIcon,
  Menu,
  MenuItem,
  Stack,
} from "@mui/material";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { DELETE_WINDOW_MS, EDIT_WINDOW_MS } from "../../constants/config";

/**
 * What can be done with one message. menu: { open, anchor, message, body }.
 * The server checks the times again.
 */
const MessageMenu = ({ menu, userId, onClose, onEdit, onDelete }) => {
  const [deleting, setDeleting] = useState(null); // { message, canForEveryone }
  const { message, body } = menu;

  const age = message ? Date.now() - new Date(message.createdAt) : 0;
  const isMine = message?.sender._id === userId;
  // Only messages that were decrypted have a mid.
  const canEdit = isMine && Boolean(body?.mid) && age < EDIT_WINDOW_MS;

  const copy = async () => {
    onClose();
    try {
      await navigator.clipboard.writeText(body.text);
      toast.success("Message copied");
    } catch {
      toast.error("Could not copy the message");
    }
  };

  const remove = (forEveryone) => {
    onDelete(deleting.message, forEveryone);
    setDeleting(null);
  };

  return (
    <>
      <Menu open={menu.open} anchorEl={menu.anchor} onClose={onClose}>
        {body?.text && !body.notice && (
          <MenuItem onClick={copy}>
            <ListItemIcon>
              <CopyIcon fontSize="small" />
            </ListItemIcon>
            Copy
          </MenuItem>
        )}
        {canEdit && (
          <MenuItem
            onClick={() => {
              onClose();
              onEdit(message, body);
            }}
          >
            <ListItemIcon>
              <EditIcon fontSize="small" />
            </ListItemIcon>
            Edit
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            onClose();
            setDeleting({
              message,
              canForEveryone: isMine && !message.deletedAt && age < DELETE_WINDOW_MS,
            });
          }}
        >
          <ListItemIcon>
            <DeleteIcon fontSize="small" />
          </ListItemIcon>
          Delete
        </MenuItem>
      </Menu>

      {deleting && (
        <Dialog open onClose={() => setDeleting(null)} maxWidth="xs" fullWidth>
          <DialogTitle>Delete message?</DialogTitle>
          <DialogContent>
            <Stack spacing={1}>
              {deleting.canForEveryone && (
                <Button color="error" variant="contained" onClick={() => remove(true)}>
                  Delete for everyone
                </Button>
              )}
              <Button color="error" variant="outlined" onClick={() => remove(false)}>
                Delete for me
              </Button>
              <Button color="inherit" onClick={() => setDeleting(null)}>
                Cancel
              </Button>
            </Stack>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};

export default MessageMenu;
