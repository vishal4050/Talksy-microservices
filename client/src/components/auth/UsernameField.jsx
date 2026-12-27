import { InputAdornment, TextField } from "@mui/material";
import React from "react";

/** A new public username. The server checks the same rules, and if it is free. */
const UsernameField = ({ value, onChange, ...props }) => (
  <TextField
    required
    fullWidth
    label="Username"
    helperText="Unique, and what others see. 3 to 20 letters, numbers, dots or underscores."
    autoComplete="off"
    value={value}
    onChange={(e) => onChange(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ""))}
    inputProps={{
      minLength: 3,
      maxLength: 20,
      pattern: "[a-z][a-z0-9._]{2,19}",
      title: "3 to 20 characters, starting with a letter",
      autoCapitalize: "none",
      spellCheck: false,
    }}
    InputProps={{ startAdornment: <InputAdornment position="start">@</InputAdornment> }}
    {...props}
  />
);

export default UsernameField;
