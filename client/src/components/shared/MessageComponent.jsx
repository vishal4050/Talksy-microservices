import { Block as BlockIcon, KeyboardArrowDown as OptionsIcon } from "@mui/icons-material";
import { Box, IconButton, Typography } from "@mui/material";
import { motion } from "framer-motion";
import moment from "moment";
import React, { memo } from "react";
import { raspberryTint } from "../../constants/color";
import EncryptedAttachment from "./EncryptedAttachment";

const MessageComponent = ({ message, body, user, showSender, onMenu }) => {
  const { sender, attachments = [], createdAt } = message;

  const isMine = sender?._id === user?._id;

  if (sender?._id === "system")
    return (
      <Typography variant="body2" color="text.secondary" textAlign="center">
        {body.text}
      </Typography>
    );

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="message"
      style={{
        alignSelf: isMine ? "flex-end" : "flex-start",
        maxWidth: "min(36rem, 90%)",
        display: "flex",
        flexDirection: isMine ? "row" : "row-reverse",
        alignItems: "center",
        gap: 4,
      }}
    >
      <IconButton
        size="small"
        aria-label="Message options"
        onClick={(e) => onMenu(e, message, body)}
        sx={{
          // Shown while pointing at the message, always on touch screens.
          "@media (hover: hover)": { opacity: 0 },
          ".message:hover &, &:focus-visible": { opacity: 1 },
        }}
      >
        <OptionsIcon fontSize="small" />
      </IconButton>
      <Box
        onContextMenu={(e) => onMenu(e, message, body)}
        sx={{
          minWidth: 0,
          bgcolor: isMine ? raspberryTint : "white",
          borderRadius: 1.6,
          [isMine ? "borderBottomRightRadius" : "borderBottomLeftRadius"]: "4px",
          px: 1.5,
          py: 1,
        }}
      >
        {!isMine && showSender && (
          <Typography color="primary" fontWeight={600} variant="body2">
            {sender.name}
          </Typography>
        )}

        {body.text && (
          <Typography
            sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
            {...(body.notice && {
              fontStyle: "italic",
              color: "text.secondary",
              variant: "body2",
            })}
          >
            {message.deletedAt && (
              <BlockIcon sx={{ fontSize: 16, mr: 0.5, verticalAlign: "text-bottom" }} />
            )}
            {body.text}
          </Typography>
        )}

        {body.files.length > 0 && (
          <Box display="flex" flexWrap="wrap" gap={1} my={0.5}>
            {body.files.map((file, index) => (
              <EncryptedAttachment key={index} file={file} url={attachments[index]?.url} />
            ))}
          </Box>
        )}

        {body.legacyUrls?.map((url) => (
          <Box key={url}>
            <a href={url} target="_blank" rel="noopener noreferrer">
              Open file
            </a>
          </Box>
        ))}

        <Typography
          variant="caption"
          color="text.secondary"
          component="time"
          dateTime={createdAt}
          title={moment(createdAt).format("LLLL")}
          display="block"
          textAlign="right"
        >
          {body.edited && "Edited · "}
          {moment(createdAt).format("LT")}
          {body.legacy && " · old message, not end-to-end encrypted"}
        </Typography>
      </Box>
    </motion.div>
  );
};

export default memo(MessageComponent);
