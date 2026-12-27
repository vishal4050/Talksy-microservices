import {
  AlternateEmail as UsernameIcon,
  ContactMail as ContactIcon,
  Key as KeyIcon,
  Logout as LogoutIcon,
  Password as PasswordIcon,
} from "@mui/icons-material";
import { Button, Divider, Drawer, Stack, Typography } from "@mui/material";
import moment from "moment";
import React from "react";
import { handleOf } from "../../lib/features";
import AvatarCard from "../shared/AvatarCard";

const Profile = ({ user, onClose, onChangePassword, onUsername, onContact, onRecovery, onLogout }) => (
  <Drawer anchor="right" open onClose={onClose}>
    <Stack width="min(20rem, 85vw)" p={3} spacing={2} height="100%">
      <Stack alignItems="center" spacing={1} pt={2}>
        <AvatarCard avatar={[user?.avatar?.url]} name={user?.name} size={120} />
        <Typography variant="h6">{user?.name}</Typography>
        <Typography color="text.secondary">{handleOf(user)}</Typography>
      </Stack>
      <Divider />
      <Detail heading="Bio" text={user?.bio} />
      {user?.email && <Detail heading="Email (only you see this)" text={user.email} />}
      {user?.phone && <Detail heading="Phone number (only you see this)" text={user.phone} />}
      <Detail heading="Joined" text={moment(user?.createdAt).format("D MMMM YYYY")} />
      <Stack flex={1} justifyContent="flex-end" spacing={1}>
        <Button startIcon={<UsernameIcon />} variant="outlined" onClick={onUsername}>
          {handleOf(user) ? "Change username" : "Choose a username"}
        </Button>
        <Button startIcon={<ContactIcon />} variant="outlined" onClick={onContact}>
          {user?.email ? "Change email or phone" : "Add email and phone"}
        </Button>
        <Button startIcon={<PasswordIcon />} variant="outlined" onClick={onChangePassword}>
          Change password
        </Button>
        <Button startIcon={<KeyIcon />} variant="outlined" onClick={onRecovery}>
          {user?.recoverySetAt ? "New recovery code" : "Set up password recovery"}
        </Button>
        <Button startIcon={<LogoutIcon />} color="inherit" onClick={onLogout}>
          Log out
        </Button>
      </Stack>
    </Stack>
  </Drawer>
);

const Detail = ({ heading, text }) => (
  <Stack>
    <Typography variant="caption" color="text.secondary">
      {heading}
    </Typography>
    <Typography sx={{ overflowWrap: "anywhere" }}>{text}</Typography>
  </Stack>
);

export default Profile;
