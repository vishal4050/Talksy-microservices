import { Visibility, VisibilityOff } from "@mui/icons-material";
import { IconButton, InputAdornment, TextField } from "@mui/material";
import React, { useState } from "react";

const PasswordField = ({ value, onChange, ...props }) => {
  const [isShown, setIsShown] = useState(false);
  return (
    <TextField
      required
      fullWidth
      label="Password"
      type={isShown ? "text" : "password"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      InputProps={{
        endAdornment: (
          <InputAdornment position="end">
            <IconButton
              edge="end"
              onClick={() => setIsShown(!isShown)}
              aria-label={isShown ? "Hide password" : "Show password"}
            >
              {isShown ? <VisibilityOff /> : <Visibility />}
            </IconButton>
          </InputAdornment>
        ),
      }}
      {...props}
    />
  );
};

export default PasswordField;
