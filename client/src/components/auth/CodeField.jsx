import { TextField } from "@mui/material";
import React from "react";

/** A six digit one-time code. Phones offer the one from the last SMS. */
const CodeField = ({ value, onChange, label, ...props }) => (
  <TextField
    required
    fullWidth
    label={label}
    autoComplete="one-time-code"
    value={value}
    onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
    inputProps={{
      inputMode: "numeric",
      pattern: "[0-9]{6}",
      title: "6 digits",
      style: { letterSpacing: "0.4em", fontSize: "1.25rem" },
    }}
    {...props}
  />
);

export default CodeField;
