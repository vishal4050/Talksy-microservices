import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useMemo,
} from "react";
import AppLayout from "../components/layout/AppLayout";
import { Alert, Button, IconButton, Skeleton, Stack, Tooltip } from "@mui/material";
import { grayColor, orange } from "../constants/color";
import {
  AttachFile as AttachFileIcon,
  Lock as LockIcon,
  Send as SendIcon,
} from "@mui/icons-material";
import { InputBox } from "../components/styles/StyledComponents";
import FileMenu from "../components/dialogs/FileMenu";
import SecurityDialog from "../components/dialogs/SecurityDialog";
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
  useSendAttachmentsMutation,
} from "../redux/api/api";
import { useErrors, useSocketEvents } from "../hooks/hook";
import { useInfiniteScrollTop } from "6pp";
import { useDispatch } from "react-redux";
import toast from "react-hot-toast";
import { setIsFileMenu } from "../redux/reducers/misc";
import { removeNewMessagesAlert } from "../redux/reducers/chat";
import { TypingLoader } from "../components/layout/Loaders";
import { useNavigate } from "react-router-dom";
import { acceptMembers, encryptForChat, findNewMembers } from "../crypto/account";
import { encryptFile } from "../crypto/envelope";
import { useDecryptedMessages } from "../hooks/useDecryptedMessages";

const MAX_TEXT = 4000;
const MAX_FILE_MB = 5;

const Chat = ({ chatId, user }) => {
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

  const { data: oldMessages } = useInfiniteScrollTop(
    containerRef,
    // Nothing more to load until we know how many pages there are.
    Math.max(1, oldMessagesChunk.data?.totalPages ?? page),
    page,
    setPage,
    oldMessagesChunk.data?.messages
  );

  const errors = [
    { isError: chatDetails.isError, error: chatDetails.error },
    { isError: oldMessagesChunk.isError, error: oldMessagesChunk.error },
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

  const messageOnChange = (e) => {
    setMessage(e.target.value);
    if (!IamTyping) {
      socket.emit(START_TYPING, { chatId });
      setIamTyping(true);
    }
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => {
      socket.emit(STOP_TYPING, { chatId });
      setIamTyping(false);
    }, 2000);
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
    if (chatDetails.isError) return navigate("/");
  }, [chatDetails.isError]);

  const newMessagesListener = useCallback(
    (data) => {
      if (data.chatId !== chatId) return;

      setMessages((prev) => [...prev, { ...data.message, live: true }]);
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

  const eventHandler = {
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
    if (page === 1) bottomRef.current?.scrollIntoView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allMessages]);

  return (
    <>
      <Stack
        ref={containerRef}
        boxSizing={"border-box"}
        padding={"1rem"}
        spacing={"1rem"}
        bgcolor={grayColor}
        height={"90%"}
        sx={{
          overflowX: "hidden",
          overflowY: "auto",
        }}
      >
        {chatDetails.isLoading && <Skeleton />}

        {allMessages.map(({ message, body }) => (
          <MessageComponent
            key={message._id}
            message={message}
            body={body}
            user={user}
          />
        ))}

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

      <form
        style={{
          height: "10%",
        }}
        onSubmit={submitHandler}
      >
        <Stack
          direction={"row"}
          height={"100%"}
          padding={"1rem"}
          alignItems={"center"}
          position={"relative"}
        >
          <IconButton
            sx={{
              position: "absolute",
              left: "1.5rem",
              rotate: "30deg",
            }}
            onClick={handleFileOpen}
          >
            <AttachFileIcon />
          </IconButton>

          <InputBox
            placeholder="Type Message Here..."
            maxLength={MAX_TEXT}
            value={message}
            onChange={messageOnChange}
          />

          <Tooltip title="End-to-end encrypted. Click to verify">
            <IconButton
              onClick={() => setIsSecurityOpen(true)}
              aria-label="Verify encryption"
            >
              <LockIcon />
            </IconButton>
          </Tooltip>

          <IconButton
            type="submit"
            disabled={isSending}
            sx={{
              rotate: "-30deg",
              bgcolor: orange,
              color: "white",
              marginLeft: "1rem",
              padding: "0.5rem",
              "&:hover": {
                bgcolor: "error.dark",
              },
            }}
          >
            <SendIcon />
          </IconButton>
        </Stack>
      </form>

      <FileMenu anchorE1={fileMenuAnchor} onSend={sendFiles} />

      {isSecurityOpen && (
        <SecurityDialog members={others} onClose={() => setIsSecurityOpen(false)} />
      )}
    </>
  );
};

export default AppLayout()(Chat);