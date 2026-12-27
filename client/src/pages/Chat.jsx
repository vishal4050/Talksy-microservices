import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useMemo,
} from "react";
import {
  Alert,
  Box,
  Button,
  IconButton,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import moment from "moment";
import {
  AttachFile as AttachFileIcon,
  Close as CloseIcon,
  KeyboardBackspace as BackIcon,
  Info as InfoIcon,
  Lock as LockIcon,
  MoreVert as MoreIcon,
  Send as SendIcon,
} from "@mui/icons-material";
import { InputBox } from "../components/styles/StyledComponents";
import MessageMenu from "../components/dialogs/MessageMenu";
import FileMenu from "../components/dialogs/FileMenu";
import FilePreviewDialog from "../components/dialogs/FilePreviewDialog";
import SecurityDialog from "../components/dialogs/SecurityDialog";
import AvatarCard from "../components/shared/AvatarCard";
import EmptyState from "../components/shared/EmptyState";
import MessageComponent from "../components/shared/MessageComponent";
import { getSocket } from "../socket";
import {
  ALERT,
  KEYS_CHANGED,
  MESSAGE_DELETED,
  MESSAGE_EDITED,
  MESSAGE_HIDDEN,
  NEW_MESSAGE,
  START_TYPING,
  STOP_TYPING,
} from "../constants/events";
import {
  useChatDetailsQuery,
  useDeleteMessageMutation,
  useEditMessageMutation,
  useGetMessagesQuery,
  useLazyGetMessagesQuery,
  useSendAttachmentsMutation,
} from "../redux/api/api";
import { useErrors, useSocketEvents } from "../hooks/hook";
import { useInfiniteScrollTop } from "6pp";
import { useDispatch } from "react-redux";
import toast from "react-hot-toast";
import { setIsFileMenu } from "../redux/reducers/misc";
import { removeNewMessagesAlert } from "../redux/reducers/chat";
import { TypingLoader } from "../components/layout/Loaders";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import {
  acceptMembers,
  encryptEdit,
  encryptForChat,
  findChangedKeys,
  findNewMembers,
  trustKeys,
} from "../crypto/account";
import { encryptFile } from "../crypto/envelope";
import { useDecryptedMessages } from "../hooks/useDecryptedMessages";

const MAX_TEXT = 4000;
const MAX_FILE_MB = 5;
const DELETED = { text: "This message was deleted", files: [], notice: true };

const Chat = ({ chatId, user, onlineUsers, openMenu }) => {
  const socket = getSocket();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const containerRef = useRef(null);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([]);
  const [page, setPage] = useState(1);
  const [fileMenuAnchor, setFileMenuAnchor] = useState(null);
  const [pickedFiles, setPickedFiles] = useState(null);
  // message ID -> what happened since it was loaded: { content }, { deletedAt }
  // or { isHidden }
  const [changes, setChanges] = useState({});
  const [messageMenu, setMessageMenu] = useState({ open: false });
  const [keysVersion, setKeysVersion] = useState(0);
  const [changedKeys, setChangedKeys] = useState([]);
  const [editing, setEditing] = useState(null); // { message, body, draft }

  const [IamTyping, setIamTyping] = useState(false);
  const [userTyping, setUserTyping] = useState(false);
  const typingTimeout = useRef(null);

  const chatDetails = useChatDetailsQuery(
    { chatId, populate: true },
    { skip: !chatId, refetchOnMountOrArgChange: true }
  );
  const [sendAttachments] = useSendAttachmentsMutation();
  const [editMessage] = useEditMessageMutation();
  const [deleteMessage] = useDeleteMessageMutation();
  const oldMessagesChunk = useGetMessagesQuery({ chatId, page });
  const [loadMessages] = useLazyGetMessagesQuery();

  const { data: oldMessages } = useInfiniteScrollTop(
    containerRef,
    // Nothing more to load until we know how many pages there are.
    Math.max(1, oldMessagesChunk.data?.totalPages ?? page),
    page,
    setPage,
    oldMessagesChunk.data?.messages
  );

  // Deleted, or this person was removed from it.
  const isGone = [chatDetails, oldMessagesChunk].some(
    ({ isError, error }) => isError && [403, 404].includes(error?.status)
  );
  const errors = [
    { isError: chatDetails.isError && !isGone, error: chatDetails.error },
    { isError: oldMessagesChunk.isError && !isGone, error: oldMessagesChunk.error },
  ];

  // currentData, because data can still hold the answer for another chat.
  const chat = chatDetails.currentData?.chat;
  const members = chat?.members;
  const others = members?.filter(({ _id }) => _id !== user._id) || [];

  const [newMembers, setNewMembers] = useState([]);
  const [isSending, setIsSending] = useState(false);
  const [isSecurityOpen, setIsSecurityOpen] = useState(false);

  // Nobody is added to the readers of this chat without the user noticing.
  useEffect(() => {
    if (!members) return;
    let current = true;
    findNewMembers(chatId, members.map(({ _id }) => _id)).then((ids) => {
      if (current) setNewMembers(members.filter(({ _id }) => ids.includes(_id)));
    });
    return () => {
      current = false;
    };
  }, [chatId, members]);

  // Friends with a new key: nothing is sent to them until the user confirms it.
  useEffect(() => {
    if (!members) return;
    let current = true;
    findChangedKeys(members.map(({ _id }) => _id))
      .then((ids) => {
        if (current) setChangedKeys(members.filter(({ _id }) => ids.includes(_id)));
      })
      .catch(() => {}); // sending checks it again and says what is wrong
    return () => {
      current = false;
    };
  }, [members, keysVersion]);

  const confirmKeys = async () => {
    await Promise.all(changedKeys.map(({ _id }) => trustKeys(_id)));
    setKeysVersion((version) => version + 1);
  };

  const confirmMembers = async () => {
    await acceptMembers(chatId, members.map(({ _id }) => _id));
    setNewMembers([]);
  };

  // Used before the chat finished loading: waits for its members.
  const loadChat = async () => {
    const current = chat ?? (await chatDetails.refetch().unwrap()).chat;
    if (current._id !== chatId) throw new Error("Please try again");
    return current;
  };

  const encrypt = async (body) => {
    const current = await loadChat();

    // Checked again here, the list may have changed a moment ago.
    const ids = current.members.map(({ _id }) => _id);
    if ((await findNewMembers(chatId, ids)).length)
      throw new Error("Please confirm the new members first");
    return encryptForChat(chatId, current.members, body);
  };

  const stopTyping = () => {
    clearTimeout(typingTimeout.current);
    socket.emit(STOP_TYPING, { chatId });
    setIamTyping(false);
  };

  const messageOnChange = (e) => {
    setMessage(e.target.value);
    if (editing) return;
    if (!IamTyping) {
      socket.emit(START_TYPING, { chatId });
      setIamTyping(true);
    }
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(stopTyping, 2000);
  };

  const handleFileOpen = (e) => {
    dispatch(setIsFileMenu(true));
    setFileMenuAnchor(e.currentTarget);
  };

  const change = useCallback(
    (id, values) => setChanges((prev) => ({ ...prev, [id]: { ...prev[id], ...values } })),
    []
  );

  const openMessageMenu = useCallback((e, target, body) => {
    e.preventDefault();
    setMessageMenu({ open: true, anchor: e.currentTarget, message: target, body });
  }, []);

  const removeMessage = async ({ _id }, forEveryone) => {
    const { error } = await deleteMessage({ messageId: _id, forEveryone });
    if (error) return toast.error(error.data?.message || "Message not deleted");
    if (editing?.message._id === _id) stopEdit();
    change(_id, forEveryone ? { deletedAt: new Date().toISOString() } : { isHidden: true });
  };

  const startEdit = useCallback((original, body) => {
    // What was being written comes back after the edit.
    setEditing((prev) => ({
      message: original,
      body,
      draft: prev ? prev.draft : inputRef.current.value,
    }));
    setMessage(body.text);
    inputRef.current.focus();
  }, []);

  const stopEdit = () => {
    setMessage(editing.draft);
    setEditing(null);
  };

  const submitEdit = async (text) => {
    const { message: original, body } = editing;
    if (text === body.text) return stopEdit();

    setIsSending(true);
    try {
      const content = await encryptEdit(chatId, (await loadChat()).members, original, {
        text,
        files: body.files,
      });
      const { error } = await editMessage({ messageId: original._id, content });
      if (error) {
        chatDetails.refetch(); // the members may have changed
        throw new Error(error.data?.message || "Message not edited");
      }
      change(original._id, { content });
      stopEdit();
    } catch (error) {
      toast.error(error.message || "Message not edited");
    } finally {
      setIsSending(false);
    }
  };

  // A picture may lose its caption, but a text can't become empty.
  const canSubmit = Boolean(message.trim() || editing?.body.files.length);

  const submitHandler = async (e) => {
    e.preventDefault();
    const text = message.trim();
    if (!canSubmit || isSending) return;
    if (editing) return submitEdit(text);

    setIsSending(true);
    try {
      const content = await encrypt({ text, files: [] });
      const reply = await socket
        .timeout(10_000)
        .emitWithAck(NEW_MESSAGE, { chatId, message: content })
        .catch(() => ({ success: false, message: "No connection, not sent" }));
      if (!reply.success) {
        chatDetails.refetch(); // the members may have changed
        throw new Error(reply.message || "Message not sent");
      }
      setMessage("");
      stopTyping();
    } catch (error) {
      toast.error(error.message || "Message not sent");
    } finally {
      setIsSending(false);
    }
  };

  const sendFiles = async (files, text) => {
    const encrypted = await Promise.all(files.map(encryptFile));
    const form = new FormData();
    form.append("chatId", chatId);
    form.append(
      "content",
      await encrypt({ text, files: encrypted.map(({ info }) => info) })
    );
    encrypted.forEach(({ blob }) => form.append("files", blob, "encrypted"));

    const { error } = await sendAttachments(form);
    if (error) {
      chatDetails.refetch();
      throw new Error(error.data?.message || "Files not sent");
    }
  };

  useEffect(() => {
    dispatch(removeNewMessagesAlert(chatId));
  }, [chatId]);

  useEffect(() => {
    if (isGone) navigate("/", { replace: true });
  }, [isGone, navigate]);

  const newMessagesListener = useCallback(
    (data) => {
      if (data.chatId !== chatId) return;

      setMessages((prev) => [...prev, { ...data.message, live: true }]);
      setUserTyping(false);
    },
    [chatId]
  );

  const editedListener = useCallback(
    (data) => {
      if (data.chatId !== chatId) return;
      change(data.messageId, { content: data.content });
    },
    [chatId, change]
  );

  const deletedListener = useCallback(
    (data) => {
      if (data.chatId !== chatId) return;
      change(data.messageId, { deletedAt: data.deletedAt });
    },
    [chatId, change]
  );

  const hiddenListener = useCallback(
    (data) => {
      if (data.chatId !== chatId) return;
      change(data.messageId, { isHidden: true });
    },
    [chatId, change]
  );

  // AppLayout has thrown away the old keys by the time this renders.
  const keysListener = useCallback(() => setKeysVersion((version) => version + 1), []);

  const startTypingListener = useCallback(
    (data) => {
      if (data.chatId !== chatId) return;
      setUserTyping(true);
    },
    [chatId]
  );

  const stopTypingListener = useCallback(
    (data) => {
      if (data.chatId !== chatId) return;
      setUserTyping(false);
    },
    [chatId]
  );

  const alertListener = useCallback(
    (data) => {
      if (data.chatId !== chatId) return;
      const messageForAlert = {
        _id: crypto.randomUUID(),
        body: { text: String(data.message), files: [], notice: true },
        sender: { _id: "system", name: "Talksy" },
        chat: chatId,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, messageForAlert]);
    },
    [chatId]
  );

  // Messages sent while the connection was lost never arrive over the socket.
  // "catchUp" keeps this answer apart from the first page loaded above, and
  // messages that are already on the page are dropped by useDecryptedMessages.
  const reconnectListener = useCallback(async () => {
    const { data } = await loadMessages({ chatId, page: 1, catchUp: true });
    if (!data) return;
    setMessages((prev) => [...prev, ...data.messages]);
    data.messages.forEach(({ _id, content, deletedAt }) =>
      change(_id, { content, deletedAt })
    );
    setKeysVersion((version) => version + 1);
  }, [chatId, loadMessages, change]);

  const eventHandler = {
    connect: reconnectListener,
    [ALERT]: alertListener,
    [NEW_MESSAGE]: newMessagesListener,
    [MESSAGE_EDITED]: editedListener,
    [MESSAGE_DELETED]: deletedListener,
    [MESSAGE_HIDDEN]: hiddenListener,
    [KEYS_CHANGED]: keysListener,
    [START_TYPING]: startTypingListener,
    [STOP_TYPING]: stopTypingListener,
  };

  useSocketEvents(socket, eventHandler);
  useErrors(errors);

  const rawMessages = useMemo(
    () =>
      [...(oldMessages || []), ...messages]
        .map((item) => (changes[item._id] ? { ...item, ...changes[item._id] } : item))
        .filter(({ isHidden }) => !isHidden)
        .map((item) => (item.deletedAt ? { ...item, body: DELETED } : item)),
    [oldMessages, messages, changes]
  );
  const allMessages = useDecryptedMessages(rawMessages, chatId, keysVersion);

  // Older pages load on scrolling up. When most of a page was deleted, there is
  // nothing to scroll, so the next one is loaded right away.
  const totalPages = oldMessagesChunk.currentData?.totalPages ?? 0;
  useEffect(() => {
    const box = containerRef.current;
    if (page < totalPages && box.scrollHeight <= box.clientHeight) setPage(page + 1);
  }, [allMessages.length, page, totalPages]);

  // Stay at the newest message, unless older pages are being read. Decrypting
  // changes the height, so that counts too. An edit further up does not.
  const readyCount = allMessages.filter(({ body }) => !body.isPending).length;
  useEffect(() => {
    if (page === 1) bottomRef.current?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allMessages.length, readyCount]);

  const isOnline = others.some(({ _id }) => onlineUsers.includes(_id));
  const title = chat && (chat.groupChat ? chat.name : others[0]?.name);
  const status = userTyping
    ? "Typing..."
    : chat?.groupChat
      ? `${members.length} members`
      : isOnline
        ? "Online"
        : "Offline";
  const picture = chat && (
    <AvatarCard
      avatar={(chat.groupChat ? members : others).map(({ avatar }) => avatar)}
      name={title}
      isOnline={!chat.groupChat && isOnline}
      size={42}
    />
  );

  return (
    <Stack height="100%" bgcolor="background.default">
      <Stack
        direction="row"
        alignItems="center"
        spacing={1.5}
        px={2}
        py={1}
        minHeight={60}
        bgcolor="background.paper"
        borderBottom={1}
        borderColor="divider"
      >
        <IconButton
          component={Link}
          to="/"
          edge="start"
          aria-label="Back to chats"
          sx={{ display: { md: "none" } }}
        >
          <BackIcon />
        </IconButton>

        {chat ? (
          <>
            {picture}
            <Box flex={1} minWidth={0}>
              <Typography fontWeight={700} noWrap>
                {title}
              </Typography>
              <Typography variant="body2" color={userTyping ? "primary" : "text.secondary"} noWrap>
                {status}
              </Typography>
            </Box>
            <Tooltip title="End-to-end encrypted. Click to verify">
              <IconButton onClick={() => setIsSecurityOpen(true)} aria-label="Verify encryption">
                <LockIcon />
              </IconButton>
            </Tooltip>
            {chat.groupChat && (
              <Tooltip title="Group details">
                <IconButton
                  component={Link}
                  to={`/groups?group=${chatId}`}
                  aria-label="Group details"
                >
                  <InfoIcon />
                </IconButton>
              </Tooltip>
            )}
            <IconButton
              aria-label="Chat options"
              onClick={(e) => openMenu(e, { _id: chatId, name: title, groupChat: chat.groupChat })}
            >
              <MoreIcon />
            </IconButton>
          </>
        ) : (
          <Skeleton width="10rem" height={32} />
        )}
      </Stack>

      <Stack
        ref={containerRef}
        flex={1}
        minHeight={0}
        p={2}
        spacing={0.75}
        sx={{ overflowX: "hidden", overflowY: "auto" }}
      >
        {oldMessagesChunk.isSuccess && !allMessages.length && (
          <EmptyState title="No messages yet" text="Say hello to start the conversation." />
        )}

        {allMessages.map(({ message, body }, index) => {
          const previous = allMessages[index - 1]?.message;
          const isNewDay =
            !previous || !moment(previous.createdAt).isSame(message.createdAt, "day");
          return (
            <React.Fragment key={message._id}>
              {isNewDay && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  textAlign="center"
                  fontWeight={600}
                  py={1}
                >
                  {dayName(message.createdAt)}
                </Typography>
              )}
              <MessageComponent
                message={message}
                body={body}
                user={user}
                onMenu={openMessageMenu}
                showSender={
                  chat?.groupChat && (isNewDay || previous.sender._id !== message.sender._id)
                }
              />
            </React.Fragment>
          );
        })}

        {newMembers.length > 0 && (
          <Alert
            severity="warning"
            action={
              <Button color="inherit" size="small" onClick={confirmMembers}>
                OK
              </Button>
            }
          >
            {newMembers.map(({ name }) => name).join(", ")} joined and can read new
            messages. Confirm this before you write.
          </Alert>
        )}

        {changedKeys.length > 0 && (
          <Alert
            severity="warning"
            action={
              <Stack>
                <Button color="inherit" size="small" onClick={confirmKeys}>
                  Confirm
                </Button>
                <Button
                  color="inherit"
                  size="small"
                  sx={{ whiteSpace: "nowrap" }}
                  onClick={() => setIsSecurityOpen(true)}
                >
                  Check code
                </Button>
              </Stack>
            }
          >
            The security code of {changedKeys.map(({ name }) => name).join(", ")} has changed.
            This happens when someone resets their password. If you did not expect it, ask
            them before you confirm.
          </Alert>
        )}

        {userTyping && <TypingLoader />}
        <div ref={bottomRef} />
      </Stack>

      {editing && (
        <Stack
          direction="row"
          alignItems="center"
          spacing={1}
          px={2}
          py={0.5}
          bgcolor="background.paper"
          borderTop={1}
          borderColor="divider"
        >
          <Box flex={1} minWidth={0}>
            <Typography variant="body2" color="primary" fontWeight={600}>
              Edit message
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap>
              {editing.body.text}
            </Typography>
          </Box>
          <IconButton aria-label="Cancel edit" disabled={isSending} onClick={stopEdit}>
            <CloseIcon />
          </IconButton>
        </Stack>
      )}

      <Stack
        component="form"
        onSubmit={submitHandler}
        direction="row"
        alignItems="center"
        spacing={1}
        p={1.5}
        bgcolor="background.paper"
        borderTop={1}
        borderColor="divider"
      >
        <Tooltip title="Send files">
          {/* A disabled button shows no tooltip, the span does. */}
          <span>
            <IconButton
              onClick={handleFileOpen}
              aria-label="Send files"
              disabled={Boolean(editing)}
            >
              <AttachFileIcon />
            </IconButton>
          </span>
        </Tooltip>

        <InputBox
          ref={inputRef}
          autoFocus
          onKeyDown={(e) => e.key === "Escape" && editing && stopEdit()}
          placeholder="Write a message"
          aria-label="Message"
          maxLength={MAX_TEXT}
          value={message}
          onChange={messageOnChange}
        />

        <IconButton
          type="submit"
          aria-label={editing ? "Save edit" : "Send"}
          disabled={isSending || !canSubmit}
          sx={{
            bgcolor: "primary.main",
            color: "white",
            "&:hover": { bgcolor: "primary.dark" },
            "&.Mui-disabled": { bgcolor: "divider" },
          }}
        >
          <SendIcon fontSize="small" />
        </IconButton>
      </Stack>

      <MessageMenu
        menu={messageMenu}
        userId={user._id}
        onClose={() => setMessageMenu((prev) => ({ ...prev, open: false }))}
        onEdit={startEdit}
        onDelete={removeMessage}
      />

      <FileMenu anchorE1={fileMenuAnchor} onPick={setPickedFiles} />

      {pickedFiles && (
        <FilePreviewDialog
          files={pickedFiles}
          maxMb={MAX_FILE_MB}
          maxText={MAX_TEXT}
          onSend={sendFiles}
          onClose={() => setPickedFiles(null)}
        />
      )}

      {isSecurityOpen && (
        <SecurityDialog
          members={others}
          onClose={() => {
            setIsSecurityOpen(false);
            keysListener(); // a new code may have been confirmed there
          }}
        />
      )}
    </Stack>
  );
};

const dayName = (date) =>
  moment(date).calendar({
    sameDay: "[Today]",
    lastDay: "[Yesterday]",
    lastWeek: "dddd",
    sameElse: "D MMMM YYYY",
  });

// The key gives each chat a fresh page: nothing from the previous chat, above
// all its member list, can be reused by mistake.
const ChatPage = () => {
  const { chatId } = useParams();
  return <Chat key={chatId} chatId={chatId} {...useOutletContext()} />;
};

export default ChatPage;
