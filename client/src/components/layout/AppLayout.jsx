import { Box } from "@mui/material";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Outlet, useLocation, useMatch, useSearchParams } from "react-router-dom";
import {
  GET_ONLINE_USERS,
  KEYS_CHANGED,
  NEW_MESSAGE_ALERT,
  NEW_REQUEST,
  ONLINE_USERS,
  PRESENCE,
  REFETCH_CHATS,
} from "../../constants/events";
import { forgetKeys } from "../../crypto/account";
import { useErrors, useSocketEvents } from "../../hooks/hook";
import { getOrSaveFromStorage } from "../../lib/features";
import api, { useMyChatsQuery } from "../../redux/api/api";
import { setNewMessagesAlert } from "../../redux/reducers/chat";
import { getSocket } from "../../socket";
import DeleteChatMenu from "../dialogs/DeleteChatMenu";
import Title from "../shared/Title";
import ChatList from "../specific/ChatList";
import Header from "./Header";

/**
 * Header and sidebar around every page of a logged in user. It stays mounted
 * while the page in the middle changes. On a phone only one of the two columns
 * fits: the list, or the chat or group that was opened from it.
 */
const AppLayout = () => {
  const dispatch = useDispatch();
  const socket = getSocket();

  const chatId = useMatch("/chat/:chatId")?.params.chatId;
  const isGroups = useLocation().pathname.startsWith("/groups");
  const groupId = useSearchParams()[0].get("group");
  const selectedId = isGroups ? groupId : chatId;

  const [onlineUsers, setOnlineUsers] = useState([]);
  const [menu, setMenu] = useState({ open: false });

  const { user } = useSelector((state) => state.auth);
  const { newMessagesAlert } = useSelector((state) => state.chat);

  const { isLoading, data, isError, error } = useMyChatsQuery("");
  useErrors([{ isError, error }]);

  useEffect(() => {
    getOrSaveFromStorage({ key: NEW_MESSAGE_ALERT, value: newMessagesAlert });
  }, [newMessagesAlert]);

  const openMenu = useCallback((e, chat) => {
    e.preventDefault();
    setMenu({ open: true, anchor: e.currentTarget, chat });
  }, []);

  const wasConnected = useRef(socket.connected);

  useSocketEvents(socket, {
    [NEW_MESSAGE_ALERT]: (alert) => {
      if (alert.chatId !== chatId) dispatch(setNewMessagesAlert(alert));
    },
    [NEW_REQUEST]: () => dispatch(api.util.invalidateTags(["Request"])),
    // Reloads the lists and whatever chat or group is open. The page itself
    // stays; Chat and Groups leave on their own if theirs no longer exists.
    [REFETCH_CHATS]: () => {
      dispatch(api.util.invalidateTags(["Chat"]));
      socket.emit(GET_ONLINE_USERS);
    },
    [KEYS_CHANGED]: ({ userId }) => forgetKeys(userId),
    [ONLINE_USERS]: setOnlineUsers,
    [PRESENCE]: ({ userId, online }) =>
      setOnlineUsers((prev) => {
        const others = prev.filter((id) => id !== userId);
        return online ? [...others, userId] : others;
      }),
    // Events sent while the connection was lost never arrive, so catch up.
    connect: () => {
      if (wasConnected.current) {
        forgetKeys();
        dispatch(api.util.invalidateTags(["Chat", "Request"]));
        socket.emit(GET_ONLINE_USERS);
      }
      wasConnected.current = true;
    },
  });

  useEffect(() => {
    socket.emit(GET_ONLINE_USERS);
  }, [socket]);

  const unread = newMessagesAlert.reduce((sum, { count }) => sum + count, 0);

  return (
    <Box display="flex" flexDirection="column" height="100dvh" overflow="hidden">
      <Title title={unread ? `(${unread}) Talksy` : "Talksy"} />
      <Header user={user} />

      <Box display="flex" flex={1} minHeight={0}>
        <Box
          component="nav"
          aria-label="Chats"
          sx={{
            display: { xs: selectedId ? "none" : "block", md: "block" },
            width: { xs: "100%", md: "21rem" },
            flexShrink: 0,
            borderRight: 1,
            borderColor: "divider",
          }}
        >
          <ChatList
            chats={data?.chats}
            isLoading={isLoading}
            isGroups={isGroups}
            selectedId={selectedId}
            onlineUsers={onlineUsers}
            newMessagesAlert={newMessagesAlert}
            onMenu={openMenu}
          />
        </Box>

        <Box
          component="main"
          sx={{
            display: { xs: selectedId ? "block" : "none", md: "block" },
            flex: 1,
            minWidth: 0,
          }}
        >
          <Outlet context={{ user, onlineUsers, openMenu }} />
        </Box>
      </Box>

      <DeleteChatMenu
        menu={menu}
        onClose={() => setMenu((prev) => ({ ...prev, open: false }))}
        openChatId={selectedId}
      />
    </Box>
  );
};

export default AppLayout;
