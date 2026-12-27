import { Alert } from "@mui/material";
import React from "react";

/** Only in development: the server has no mail settings and printed the code. */
const NoMailAlert = () => (
  <Alert severity="warning">
    No email was sent, because this server has no mail settings yet. The code is in the
    terminal where the server runs. To send real emails, fill in SMTP_HOST, SMTP_USER and
    SMTP_PASSWORD in .env and restart the server.
  </Alert>
);

export default NoMailAlert;
