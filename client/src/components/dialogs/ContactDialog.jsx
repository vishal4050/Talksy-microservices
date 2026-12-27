import { Button, Dialog, DialogContent, DialogTitle, Typography } from "@mui/material";
import axios from "axios";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { server } from "../../constants/config";
import { deriveSecrets } from "../../crypto/keys";
import { userExists } from "../../redux/reducers/auth";
import ContactForm from "../auth/ContactForm";
import PasswordField from "../auth/PasswordField";

const config = { withCredentials: true };

/** Add or change the email address and phone number of this account. */
const ContactDialog = ({ onClose }) => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const [password, setPassword] = useState("");

  const sendCodes = async (contact) =>
    (await axios.post(`${server}/api/v1/user/contact-code`, contact, config)).data;

  const submitHandler = async (contact) => {
    const { loginKey } = await deriveSecrets(user.username, password);
    try {
      const { data } = await axios.put(
        `${server}/api/v1/user/contact`, { ...contact, password: loginKey }, config
      );
      dispatch(userExists({ ...user, ...data.contact }));
      toast.success(data.message);
      onClose();
    } catch (error) {
      if (error?.response?.status === 401)
        throw new Error("Password is wrong. Go back to change it.");
      throw error;
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Email and phone number</DialogTitle>
      <DialogContent>
        <Typography color="text.secondary" pb={2}>
          You can log in with them, and get a code there if you forget your password.
        </Typography>
        <ContactForm
          initialEmail={user.email}
          initialPhone={user.phone}
          sendCodes={sendCodes}
          onSubmit={submitHandler}
          submitLabel="Save"
        >
          <PasswordField
            label="Your password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
          />
        </ContactForm>
        <Button fullWidth color="inherit" onClick={onClose} sx={{ mt: 1 }}>
          Cancel
        </Button>
      </DialogContent>
    </Dialog>
  );
};

export default ContactDialog;
