import { Button, Stack, TextField, Typography } from "@mui/material";
import React, { useState } from "react";
import toast from "react-hot-toast";
import CodeField from "./CodeField";
import NoMailAlert from "./NoMailAlert";

const messageOf = (error) =>
  error?.response?.data?.message || error.message || "Something went wrong";

/**
 * Asks for an email address and phone number in two steps: the fields, then the
 * codes that were sent there.
 *   children         more fields for the first step
 *   check            returns a complaint about those fields, or nothing
 *   sendCodes        ({ email, phone }) => { needsPhoneCode, isPrinted }
 *   onSubmit         ({ email, phone, emailCode, phoneCode }), may throw
 */
const ContactForm = ({
  children, initialEmail = "", initialPhone = "", check, sendCodes, onSubmit, submitLabel,
}) => {
  const [email, setEmail] = useState(initialEmail);
  const [phone, setPhone] = useState(initialPhone);
  const [emailCode, setEmailCode] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [sent, setSent] = useState(null); // { needsPhoneCode, isPrinted }
  const [isLoading, setIsLoading] = useState(false);

  const run = async (action) => {
    setIsLoading(true);
    try {
      await action();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setIsLoading(false);
    }
  };

  const send = () =>
    run(async () => {
      const answer = await sendCodes({ email, phone });
      setSent(answer);
      setEmailCode("");
      setPhoneCode("");
      if (!answer.isPrinted) toast.success("Code sent");
    });

  const submitHandler = (e) => {
    e.preventDefault();
    if (sent)
      return run(() =>
        onSubmit({ email, phone, emailCode, ...(sent.needsPhoneCode && { phoneCode }) })
      );
    const complaint = check?.();
    if (complaint) return toast.error(complaint);
    send();
  };

  return (
    <form onSubmit={submitHandler}>
      {/* Hidden, not removed, so the values and the picture survive going back. */}
      <Stack spacing={2} display={sent ? "none" : "flex"}>
        {children}
        <TextField
          required
          fullWidth
          type="email"
          label="Email"
          helperText="Email and phone number are private. Nobody else sees them."
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          required
          fullWidth
          type="tel"
          label="Phone number"
          placeholder="+91 98765 43210"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <Button type="submit" variant="contained" size="large" disabled={isLoading || Boolean(sent)}>
          {isLoading ? "Sending code..." : "Continue"}
        </Button>
      </Stack>

      {sent && (
        <Stack spacing={2}>
          <Typography variant="h6">Enter your code</Typography>
          {sent.isPrinted ? (
            <NoMailAlert />
          ) : (
            <Typography color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
              We sent a 6-digit code to {email}
              {sent.needsPhoneCode && ` and another one to ${phone}`}. It works for 10
              minutes. Check your spam folder too.
            </Typography>
          )}
          <CodeField autoFocus label="Code from the email" value={emailCode} onChange={setEmailCode} />
          {sent.needsPhoneCode && (
            <CodeField label="Code from the SMS" value={phoneCode} onChange={setPhoneCode} />
          )}
          <Button type="submit" variant="contained" size="large" disabled={isLoading}>
            {isLoading ? "One moment..." : submitLabel}
          </Button>
          <Stack direction="row" justifyContent="space-between">
            <Button color="inherit" disabled={isLoading} onClick={() => setSent(null)}>
              Back
            </Button>
            <Button disabled={isLoading} onClick={send}>
              Send again
            </Button>
          </Stack>
        </Stack>
      )}
    </form>
  );
};

export default ContactForm;
