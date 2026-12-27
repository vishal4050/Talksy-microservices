import { Box, Stack, keyframes } from "@mui/material";
import React from "react";
import Logo from "../shared/Logo";

const pulse = keyframes`50% { opacity: 0.45; }`;
const bounce = keyframes`30% { transform: translateY(-4px); }`;

const LayoutLoader = () => (
  <Stack height="100dvh" alignItems="center" justifyContent="center" role="status">
    <Box sx={{ animation: `${pulse} 1.4s ease-in-out infinite` }}>
      <Logo size={48} />
    </Box>
  </Stack>
);

const TypingLoader = () => (
  <Stack
    direction="row"
    spacing={0.5}
    role="status"
    aria-label="Typing"
    sx={{ alignSelf: "flex-start", bgcolor: "white", borderRadius: 1.6, px: 1.5, py: 1.25 }}
  >
    {[0, 1, 2].map((i) => (
      <Box
        key={i}
        sx={{
          width: 7,
          height: 7,
          borderRadius: "50%",
          bgcolor: "text.secondary",
          animation: `${bounce} 1s ${i * 0.15}s infinite`,
        }}
      />
    ))}
  </Stack>
);

export { TypingLoader, LayoutLoader };
