import { Box, Typography } from "@mui/material";
import React, { memo } from "react";
import { lightBlue } from "../../constants/color";
import moment from "moment";
import EncryptedAttachment from "./EncryptedAttachment";
import { motion } from "framer-motion";

const MessageComponent = ({ message, body, user }) => {
  const { sender, attachments = [], createdAt } = message;

  const sameSender = sender?._id === user?._id;

  const timeAgo = moment(createdAt).fromNow();

  return (
    <motion.div
      initial={{ opacity: 0, x: "-100%" }}
      whileInView={{ opacity: 1, x: 0 }}
      style={{
        alignSelf: sameSender ? "flex-end" : "flex-start",
        backgroundColor: "white",
        color: "black",
        borderRadius: "5px",
        padding: "0.5rem",
        width: "fit-content",
      }}
    >
      {!sameSender && (
        <Typography color={lightBlue} fontWeight={"600"} variant="caption">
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
        <EncryptedAttachment
          key={index}
          file={file}
          url={attachments[index]?.url}
        />
      ))}

      {body.legacyUrls?.map((url) => (
        <Box key={url}>
          <a href={url} target="_blank" rel="noopener noreferrer">
            Open file
          </a>
        </Box>
      ))}

      <Typography variant="caption" color={"text.secondary"}>
        {timeAgo}
        {body.legacy && " · old message, not end-to-end encrypted"}
      </Typography>
    </motion.div>
  );
};

export default memo(MessageComponent);
