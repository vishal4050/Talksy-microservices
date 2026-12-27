import React from "react";
import { Stack, Typography } from "@mui/material";

const Logo = ({ size = 32, withName = true, color = "inherit" }) => (
  <Stack direction="row" alignItems="center" spacing={1} color={color}>
    <img src="/talksy.svg" alt={withName ? "" : "Talksy"} width={size} height={size} />
    {withName && (
      <Typography
        component="span"
        sx={{ fontSize: size * 0.72, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1 }}
      >
        Talksy
      </Typography>
    )}
  </Stack>
);

export default Logo;
