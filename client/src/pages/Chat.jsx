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
  KeyboardBackspace as BackIcon,
  Info as InfoIcon,
  Lock as LockIcon,
  Send as SendIcon,
} from "@mui/icons-material";
import { InputBox } from "../components/styles/StyledComponents";
import FileMenu from "../components/dialogs/FileMenu";
import SecurityDialog from "../components/dialogs/SecurityDialog";
import AvatarCard from "../components/shared/AvatarCard";
import EmptyState from "../components/shared/EmptyState";
import MessageComponent from "../components/shared/MessageComponent";
import { getSocket } from "../socket";
import {
  ALERT,
  NEW_MESSAGE,
  START_TYPING,
  STOP_TYPING,
} from "../constants/events";
import {
  useChatDetailsQuery,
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
import { acceptMembers, encryptForChat, findNewMembers } from "../crypto/account";
import { encryptFile } from "../crypto/envelope";
import { useDecryptedMessages } from "../hooks/useDecryptedMessages";

const MAX_TEXT = 4000;
const MAX_FILE_MB = 5;

const Chat = ({ chatId, user, onlineUsers }) => {
  const socket = getSocket();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const containerRef = useRef(null);
  const bottomRef = useRef(null);

  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([]);
  const [page, setPage] = useState(1);
  const [fileMenuAnchor, setFileMenuAnchor] = useState(null);

  const [IamTyping, setIamTyping] = useState(false);
  const [userTyping, setUserTyping] = useState(false);
  const typingTimeout = useRef(null);

  const chatDetails = useChatDetailsQuery(
    { chatId, populate: true },
    { skip: !chatId, refetchOnMountOrArgChange: true }
  );
  const [sendAttachments] = useSendAttachmentsMutation();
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

  const confirmMembers = async () => {
    await acceptMembers(chatId, members.map(({ _id }) => _id));
    setNewMembers([]);
  };

  const encrypt = async (body) => {
    // Sent before the chat finished loading: wait for its members.
    const current = chat ?? (await chatDetails.refetch().unwrap()).chat;
    if (current._id !== chatId) throw new Error("Please try again");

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

  const submitHandler = async (e) => {
    e.preventDefault();
    const text = message.trim();
    if (!text || isSending) return;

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

  const sendFiles = async (files) => {
    if (files.some((file) => file.size > MAX_FILE_MB * 1024 * 1024))
      throw new Error(`Files can be up to ${MAX_FILE_MB} MB`);

    const encrypted = await Promise.all(files.map(encryptFile));
    const form = new FormData();
    form.append("chatId", chatId);
    form.append(
      "content",
      await encrypt({ text: "", files: encrypted.map(({ info }) => info) })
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
    if (data) setMessages((prev) => [...prev, ...data.messages]);
  }, [chatId, loadMessages]);

  const eventHandler = {
    connect: reconnectListener,
    [ALERT]: alertListener,
    [NEW_MESSAGE]: newMessagesListener,
    [START_TYPING]: startTypingListener,
    [STOP_TYPING]: stopTypingListener,
  };

  useSocketEvents(socket, eventHandler);
  useErrors(errors);

  const rawMessages = useMemo(
    () => [...(oldMessages || []), ...messages],
    [oldMessages, messages]
  );
  const allMessages = useDecryptedMessages(rawMessages, chatId);

  // Stay at the newest message, unless older pages are being read.
  useEffect(() => {
    if (page === 1) bottomRef.current?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allMessages]);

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

        {userTyping && <TypingLoader />}
        <div ref={bottomRef} />
      </Stack>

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
          <IconButton onClick={handleFileOpen} aria-label="Send files">
            <AttachFileIcon />
          </IconButton>
        </Tooltip>

        <InputBox
          autoFocus
          placeholder="Write a message"
          aria-label="Message"
          maxLength={MAX_TEXT}
          value={message}
          onChange={messageOnChange}
        />

        <IconButton
          type="submit"
          aria-label="Send"
          disabled={isSending || !message.trim()}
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

      <FileMenu anchorE1={fileMenuAnchor} onSend={sendFiles} />

      {isSecurityOpen && (
        <SecurityDialog members={others} onClose={() => setIsSecurityOpen(false)} />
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
