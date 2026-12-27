import { Box, Typography } from "@mui/material";
import { motion } from "framer-motion";
import moment from "moment";
import React, { memo } from "react";
import { raspberryTint } from "../../constants/color";
import EncryptedAttachment from "./EncryptedAttachment";

const MessageComponent = ({ message, body, user, showSender }) => {
  const { sender, attachments = [], createdAt } = message;

  if (sender?._id === "system")
    return (
      <Typography variant="body2" color="text.secondary" textAlign="center">
        {body.text}
      </Typography>
    );

  const isMine = sender?._id === user?._id;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      style={{ alignSelf: isMine ? "flex-end" : "flex-start", maxWidth: "min(34rem, 85%)" }}
    >
      <Box
        sx={{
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

        {body.files.map((file, index) => (
          <EncryptedAttachment key={index} file={file} url={attachments[index]?.url} />
        ))}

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
          {moment(createdAt).format("LT")}
          {body.legacy && " · old message, not end-to-end encrypted"}
        </Typography>
      </Box>
    </motion.div>
  );
};

export default memo(MessageComponent);
