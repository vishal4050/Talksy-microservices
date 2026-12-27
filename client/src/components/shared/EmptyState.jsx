import { Stack, Typography } from "@mui/material";
import React from "react";

const EmptyState = ({ title, text, children }) => (
  <Stack
    alignItems="center"
    justifyContent="center"
    spacing={1}
    p={3}
    textAlign="center"
    height="100%"
  >
    <Typography variant="h6">{title}</Typography>
    {text && (
      <Typography color="text.secondary" maxWidth="26rem">
        {text}
      </Typography>
    )}
    {children && (
      <Stack direction="row" flexWrap="wrap" justifyContent="center" gap={1} pt={1.5}>
        {children}
      </Stack>
    )}
  </Stack>
);

export default EmptyState;
