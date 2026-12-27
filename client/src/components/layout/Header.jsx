import {
  GroupAdd as GroupAddIcon,
  Notifications as NotificationsIcon,
  PersonAdd as PersonAddIcon,
} from "@mui/icons-material";
import { Avatar, Backdrop, Badge, Box, IconButton, Stack, Tooltip } from "@mui/material";
import axios from "axios";
import React, { Suspense, lazy, useState } from "react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { server } from "../../constants/config";
import { lockAccount } from "../../crypto/account";
import { transformImage } from "../../lib/features";
import { useGetNotificationsQuery } from "../../redux/api/api";
import { userNotExists } from "../../redux/reducers/auth";
import {
  setIsContact,
  setIsNewGroup,
  setIsNotification,
  setIsRecovery,
  setIsSearch,
  setIsUsername,
} from "../../redux/reducers/misc";
import Logo from "../shared/Logo";

const SearchDialog = lazy(() => import("../specific/Search"));
const NotificationDialog = lazy(() => import("../specific/Notifications"));
const NewGroupDialog = lazy(() => import("../specific/NewGroup"));
const ProfileDrawer = lazy(() => import("../specific/Profile"));
const ChangePasswordDialog = lazy(() => import("../dialogs/ChangePasswordDialog"));
const ContactDialog = lazy(() => import("../dialogs/ContactDialog"));
const UsernameDialog = lazy(() => import("../dialogs/UsernameDialog"));
const RecoveryDialog = lazy(() => import("../dialogs/RecoveryDialog"));

const Header = ({ user }) => {
  const dispatch = useDispatch();
  const { isSearch, isNotification, isNewGroup, isRecovery, isContact, isUsername } =
    useSelector((state) => state.misc);
  const [isProfile, setIsProfile] = useState(false);
  const [isChangePassword, setIsChangePassword] = useState(false);

  // Also counts requests that arrived while this person was away.
  const { data } = useGetNotificationsQuery();
  const requestCount = data?.allRequests.length;

  const logoutHandler = async () => {
    try {
      const { data } = await axios.post(
        `${server}/api/v1/user/logout`,
        {},
        { withCredentials: true }
      );
      await lockAccount();
      dispatch(userNotExists());
      toast.success(data.message);
    } catch (error) {
      toast.error(error?.response?.data?.message || "Something went wrong");
    }
  };

  return (
    <>
      <Box
        component="header"
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: "3.75rem",
          flexShrink: 0,
          px: 2,
          bgcolor: "text.primary",
          color: "white",
        }}
      >
        <Link to="/" style={{ color: "inherit", textDecoration: "none" }} aria-label="Talksy home">
          <Logo />
        </Link>

        <Stack direction="row" alignItems="center" spacing={0.5}>
          <IconBtn title="Find people" onClick={() => dispatch(setIsSearch(true))}>
            <PersonAddIcon />
          </IconBtn>
          <IconBtn title="New group" onClick={() => dispatch(setIsNewGroup(true))}>
            <GroupAddIcon />
          </IconBtn>
          <IconBtn title="Friend requests" onClick={() => dispatch(setIsNotification(true))}>
            <Badge badgeContent={requestCount} color="primary">
              <NotificationsIcon />
            </Badge>
          </IconBtn>
          <IconBtn title="Your profile" onClick={() => setIsProfile(true)}>
            <Avatar src={transformImage(user?.avatar?.url)} alt="" sx={{ width: 32, height: 32 }} />
          </IconBtn>
        </Stack>
      </Box>

      <Suspense fallback={<Backdrop open />}>
        {isSearch && <SearchDialog />}
        {isNotification && <NotificationDialog />}
        {isNewGroup && <NewGroupDialog />}
        {isProfile && (
          <ProfileDrawer
            user={user}
            onClose={() => setIsProfile(false)}
            onLogout={logoutHandler}
            onChangePassword={() => {
              setIsProfile(false);
              setIsChangePassword(true);
            }}
            onUsername={() => {
              setIsProfile(false);
              dispatch(setIsUsername(true));
            }}
            onContact={() => {
              setIsProfile(false);
              dispatch(setIsContact(true));
            }}
            onRecovery={() => {
              setIsProfile(false);
              dispatch(setIsRecovery(true));
            }}
          />
        )}
        {isUsername && (
          <UsernameDialog onClose={() => dispatch(setIsUsername(false))} />
        )}
        {isContact && <ContactDialog onClose={() => dispatch(setIsContact(false))} />}
        {isRecovery && <RecoveryDialog onClose={() => dispatch(setIsRecovery(false))} />}
        {isChangePassword && (
          <ChangePasswordDialog onClose={() => setIsChangePassword(false)} />
        )}
      </Suspense>
    </>
  );
};

const IconBtn = ({ title, onClick, children }) => (
  <Tooltip title={title}>
    <IconButton color="inherit" aria-label={title} onClick={onClick}>
      {children}
    </IconButton>
  </Tooltip>
);

export default Header;
