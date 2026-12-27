import { Edit as EditIcon } from "@mui/icons-material";
import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import { motion } from "framer-motion";
import moment from "moment";
import React, { memo, useEffect, useState } from "react";
import { raspberryTint } from "../../constants/color";
import { EDIT_WINDOW_MS } from "../../constants/config";
import EncryptedAttachment from "./EncryptedAttachment";

/** True until the time to edit a message is over. */
const useIsEditable = (createdAt, isPossible) => {
  const left = new Date(createdAt).getTime() + EDIT_WINDOW_MS - Date.now();
  const [isOver, setIsOver] = useState(left <= 0);

  useEffect(() => {
    if (!isPossible || isOver) return;
    const timer = setTimeout(() => setIsOver(true), left);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPossible, isOver]);

  return isPossible && !isOver;
};

const MessageComponent = ({ message, body, user, showSender, onEdit }) => {
  const { sender, attachments = [], createdAt } = message;

  const isMine = sender?._id === user?._id;
  // Only messages that were decrypted have a mid.
  const isEditable = useIsEditable(createdAt, isMine && Boolean(body.mid));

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
        alignItems: "center",
        gap: 4,
      }}
    >
      {isEditable && (
        <Tooltip title="Edit">
          <IconButton
            size="small"
            aria-label="Edit message"
            onClick={() => onEdit(message, body)}
            sx={{
              // Shown while pointing at the message, always on touch screens.
              "@media (hover: hover)": { opacity: 0 },
              ".message:hover &, &:focus-visible": { opacity: 1 },
            }}
          >
            <EditIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
      <Box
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
