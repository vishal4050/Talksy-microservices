import {
  KeyboardBackspace as BackIcon,
  ChatBubble as ChatIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  ExitToApp as ExitToAppIcon,
  PersonAdd as PersonAddIcon,
  PersonRemove as PersonRemoveIcon,
} from "@mui/icons-material";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  List,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import React, { Suspense, lazy, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import ConfirmDialog from "../components/dialogs/ConfirmDialog";
import AvatarCard from "../components/shared/AvatarCard";
import EmptyState from "../components/shared/EmptyState";
import FilterField from "../components/shared/FilterField";
import UserItem from "../components/shared/UserItem";
import { useAsyncMutation, useErrors } from "../hooks/hook";
import { handleOf } from "../lib/features";
import {
  useChatDetailsQuery,
  useDeleteChatMutation,
  useLeaveGroupMutation,
  useRemoveGroupMemberMutation,
  useRenameGroupMutation,
} from "../redux/api/api";
import { setIsAddMember, setIsNewGroup } from "../redux/reducers/misc";

const AddMemberDialog = lazy(() => import("../components/dialogs/AddMemberDialog"));

const MIN_MEMBERS = 3;
const MAX_NAME = 110;
const FILTER_FROM = 8; // shorter lists are read at a glance

const Groups = () => {
  const chatId = useSearchParams()[0].get("group");
  const dispatch = useDispatch();

  return (
    <Box bgcolor="background.default" height="100%" sx={{ overflowY: "auto" }}>
      {chatId ? (
        // The key gives each group a fresh page, nothing carries over.
        <GroupDetails key={chatId} chatId={chatId} />
      ) : (
        <EmptyState
          title="Your groups"
          text="Pick a group to see who is in it, or start a new one with at least two friends."
        >
          <Button variant="contained" onClick={() => dispatch(setIsNewGroup(true))}>
            New group
          </Button>
        </EmptyState>
      )}
    </Box>
  );
};

const GroupDetails = ({ chatId }) => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { user, onlineUsers } = useOutletContext();
  const { isAddMember } = useSelector((state) => state.misc);

  const { data, isError, error } = useChatDetailsQuery({ chatId, populate: true });

  const [removeMember, isRemoving] = useAsyncMutation(useRemoveGroupMemberMutation);
  const [deleteGroup, isDeleting] = useAsyncMutation(useDeleteChatMutation);
  const [leaveGroup, isLeaving] = useAsyncMutation(useLeaveGroupMutation);

  const [filter, setFilter] = useState("");
  const [removingId, setRemovingId] = useState("");
  const [confirm, setConfirm] = useState(null);

  // Deleted, or this person was removed from it.
  const isGone = isError && [403, 404].includes(error?.status);
  useErrors([{ isError: isError && !isGone, error }]);
  useEffect(() => {
    if (isGone) navigate("/groups", { replace: true });
  }, [isGone, navigate]);

  // An open dialog must not reappear in the next group.
  useEffect(() => () => dispatch(setIsAddMember(false)), [dispatch]);

  const chat = data?.chat;
  if (!chat)
    return (
      <Stack maxWidth="44rem" mx="auto" p={3} spacing={2}>
        <Skeleton variant="rounded" height={190} />
        <Skeleton variant="rounded" height={260} />
      </Stack>
    );

  const { members, name, creator } = chat;
  const isAdmin = creator === user._id;
  const onlineCount = members.filter(({ _id }) => onlineUsers.includes(_id)).length;
  const shown = members.filter((member) =>
    member.name.toLowerCase().includes(filter.trim().toLowerCase())
  );
  const canRemove = members.length > MIN_MEMBERS;

  const leave = async () => {
    if (await leaveGroup("Leaving group...", chatId)) navigate("/groups");
  };
  const remove = async () => {
    if (await deleteGroup("Deleting group...", chatId)) navigate("/groups");
  };
  const removeOne = async (userId) => {
    setRemovingId(userId);
    await removeMember("Removing member...", { chatId, userId });
    setRemovingId("");
  };

  return (
    <Stack maxWidth="44rem" mx="auto" p={{ xs: 2, md: 3 }} spacing={2}>
      <IconButton
        component={Link}
        to="/groups"
        aria-label="Back to groups"
        sx={{ display: { md: "none" }, alignSelf: "flex-start" }}
      >
        <BackIcon />
      </IconButton>

      <Paper variant="outlined" sx={{ p: 3, borderRadius: 1.6 }}>
        <Stack direction={{ xs: "column", sm: "row" }} alignItems="center" spacing={2.5}>
          <AvatarCard avatar={members.map(({ avatar }) => avatar)} name={name} size={88} />
          <Box flex={1} minWidth={0} width="100%" textAlign={{ xs: "center", sm: "left" }}>
            <GroupName chatId={chatId} name={name} canEdit={isAdmin} />
            <Typography color="text.secondary">
              {members.length} members
              {onlineCount > 0 && `, ${onlineCount} online`}
            </Typography>
          </Box>
          <Button
            component={Link}
            to={`/chat/${chatId}`}
            variant="contained"
            startIcon={<ChatIcon />}
            sx={{ flexShrink: 0 }}
          >
            Open chat
          </Button>
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 1.6 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" px={1} pb={1}>
          <Typography variant="h6" component="h2">
            Members
          </Typography>
          {isAdmin && (
            <Button startIcon={<PersonAddIcon />} onClick={() => dispatch(setIsAddMember(true))}>
              Add members
            </Button>
          )}
        </Stack>

        {members.length >= FILTER_FROM && (
          <FilterField label="Find a member" value={filter} onChange={setFilter} />
        )}

        <List disablePadding>
          {shown.map((member) => {
            const isMe = member._id === user._id;
            const isOnline = onlineUsers.includes(member._id);
            return (
              <UserItem
                key={member._id}
                user={member}
                isOnline={isOnline}
                detail={[handleOf(member), isMe ? "You" : isOnline ? "Online" : "Offline"]
                  .filter(Boolean)
                  .join(" · ")}
              >
                {member._id === creator && <Chip size="small" label="Admin" />}
                {isAdmin && !isMe && (
                  <Tooltip
                    title={
                      canRemove
                        ? `Remove ${member.name}`
                        : `A group needs at least ${MIN_MEMBERS} members`
                    }
                  >
                    {/* A disabled button shows no tooltip, the span does. */}
                    <span>
                      <IconButton
                        aria-label={`Remove ${member.name}`}
                        disabled={!canRemove || isRemoving}
                        onClick={() =>
                          setConfirm({
                            title: `Remove ${member.name}?`,
                            text: "They can't read messages sent after this.",
                            action: "Remove",
                            onConfirm: () => removeOne(member._id),
                          })
                        }
                      >
                        {removingId === member._id ? (
                          <CircularProgress size={20} />
                        ) : (
                          <PersonRemoveIcon fontSize="small" />
                        )}
                      </IconButton>
                    </span>
                  </Tooltip>
                )}
              </UserItem>
            );
          })}
          {!shown.length && (
            <Typography color="text.secondary" textAlign="center" py={2}>
              No member matches “{filter}”
            </Typography>
          )}
        </List>
      </Paper>

      <Stack direction="row" flexWrap="wrap" gap={1}>
        <Tooltip
          title={
            members.length > MIN_MEMBERS
              ? ""
              : `You can't leave: a group needs at least ${MIN_MEMBERS} members`
          }
        >
          <span>
            <Button
              color="inherit"
              startIcon={<ExitToAppIcon />}
              disabled={isLeaving || members.length <= MIN_MEMBERS}
              onClick={() =>
                setConfirm({
                  title: `Leave ${name}?`,
                  text: isAdmin
                    ? "Another member becomes the admin. You will no longer get messages from this group."
                    : "You will no longer get messages from this group.",
                  action: "Leave group",
                  onConfirm: leave,
                })
              }
            >
              Leave group
            </Button>
          </span>
        </Tooltip>
        {isAdmin && (
          <Button
            color="error"
            startIcon={<DeleteIcon />}
            disabled={isDeleting}
            onClick={() =>
              setConfirm({
                title: `Delete ${name}?`,
                text: "The group and all its messages are deleted for everyone. This can't be undone.",
                action: "Delete group",
                onConfirm: remove,
              })
            }
          >
            Delete group
          </Button>
        )}
      </Stack>

      {isAddMember && (
        <Suspense fallback={null}>
          <AddMemberDialog chatId={chatId} />
        </Suspense>
      )}
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    </Stack>
  );
};

const GroupName = ({ chatId, name, canEdit }) => {
  const [draft, setDraft] = useState(null); // null: not editing
  const [renameGroup, isRenaming] = useAsyncMutation(useRenameGroupMutation);

  const submitHandler = async (e) => {
    e.preventDefault();
    const next = draft.trim();
    if (next === name) return setDraft(null);
    if (await renameGroup("Renaming group...", { chatId, name: next })) setDraft(null);
  };

  if (draft === null)
    return (
      <Stack
        direction="row"
        alignItems="center"
        justifyContent={{ xs: "center", sm: "flex-start" }}
        spacing={0.5}
      >
        <Typography variant="h5" component="h1" sx={{ overflowWrap: "anywhere" }}>
          {name}
        </Typography>
        {canEdit && (
          <Tooltip title="Rename">
            <IconButton size="small" aria-label="Rename group" onClick={() => setDraft(name)}>
              <EditIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Stack>
    );

  return (
    <form onSubmit={submitHandler}>
      <TextField
        autoFocus
        fullWidth
        size="small"
        label="Group name"
        value={draft}
        inputProps={{ maxLength: MAX_NAME }}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setDraft(null)}
      />
      <Stack direction="row" spacing={1} py={1}>
        <Button size="small" type="submit" variant="contained" disabled={isRenaming || !draft.trim()}>
          Save
        </Button>
        <Button size="small" color="inherit" onClick={() => setDraft(null)}>
          Cancel
        </Button>
      </Stack>
    </form>
  );
};

export default Groups;
