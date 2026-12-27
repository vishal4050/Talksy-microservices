import {
  Close as CloseIcon,
  InsertDriveFile as FileIcon,
  Send as SendIcon,
} from "@mui/icons-material";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";

const MAX_FILES = 5;

const sizeOf = (bytes) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** The picked files, before they are sent. onSend(files, caption) sends them. */
const FilePreviewDialog = ({ files: picked, maxMb, maxText, onSend, onClose }) => {
  const [files, setFiles] = useState(picked);
  const [caption, setCaption] = useState("");
  const [isSending, setIsSending] = useState(false);

  const isTooBig = ({ size }) => size > maxMb * 1024 * 1024;
  const problem =
    files.length > MAX_FILES
      ? `You can send ${MAX_FILES} files at a time. Remove ${files.length - MAX_FILES}.`
      : files.some(isTooBig) && `Files can be up to ${maxMb} MB. Remove the bigger ones.`;

  const remove = (file) => {
    const rest = files.filter((item) => item !== file);
    if (rest.length) setFiles(rest);
    else onClose();
  };

  const submitHandler = async (e) => {
    e.preventDefault();
    if (isSending) return;
    setIsSending(true);
    try {
      await onSend(files, caption.trim());
      onClose();
    } catch (error) {
      toast.error(error.message || "Not sent");
      setIsSending(false);
    }
  };

  return (
    <Dialog open onClose={isSending ? undefined : onClose} maxWidth="sm" fullWidth>
      <form onSubmit={submitHandler}>
        <DialogTitle>
          {files.length === 1 ? "Send this file?" : `Send ${files.length} files?`}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Box
              sx={{
                display: "grid",
                gap: 1.5,
                gridTemplateColumns:
                  files.length === 1 ? "1fr" : "repeat(auto-fill, minmax(11rem, 1fr))",
              }}
            >
              {files.map((file, index) => (
                <Preview
                  key={`${file.name}-${file.lastModified}-${index}`}
                  file={file}
                  height={files.length === 1 ? "min(20rem, 45vh)" : "9rem"}
                  isTooBig={isTooBig(file)}
                  onRemove={isSending ? undefined : () => remove(file)}
                />
              ))}
            </Box>
            {problem && <Alert severity="error">{problem}</Alert>}
            <TextField
              autoFocus
              fullWidth
              size="small"
              label="Add a message (optional)"
              value={caption}
              disabled={isSending}
              inputProps={{ maxLength: maxText }}
              onChange={(e) => setCaption(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button color="inherit" disabled={isSending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            endIcon={<SendIcon />}
            disabled={isSending || Boolean(problem)}
          >
            {isSending ? "Sending..." : "Send"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

const Preview = ({ file, height, isTooBig, onRemove }) => {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const kind = file.type.split("/")[0];
  const media = {
    src: url,
    onError: () => setFailed(true),
    style: { maxWidth: "100%", maxHeight: "100%", objectFit: "contain" },
  };

  return (
    <Box minWidth={0}>
      <Box
        sx={{
          position: "relative",
          height,
          display: "grid",
          placeItems: "center",
          bgcolor: "background.default",
          border: 1,
          borderColor: isTooBig ? "error.main" : "divider",
          borderRadius: 1,
          overflow: "hidden",
          "& > *": { minWidth: 0, minHeight: 0 },
        }}
      >
        {url && !failed && kind === "image" ? (
          <img {...media} alt={file.name} />
        ) : url && !failed && kind === "video" ? (
          <video {...media} controls />
        ) : url && !failed && kind === "audio" ? (
          <audio {...media} controls />
        ) : (
          <FileIcon color="action" sx={{ fontSize: 56 }} />
        )}
        {onRemove && (
          <IconButton
            size="small"
            aria-label={`Remove ${file.name}`}
            onClick={onRemove}
            sx={{
              position: "absolute",
              top: 6,
              right: 6,
              bgcolor: "text.primary",
              color: "white",
              "&:hover": { bgcolor: "primary.main" },
            }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        )}
      </Box>
      <Typography variant="body2" noWrap title={file.name} mt={0.5}>
        {file.name}
      </Typography>
      <Typography variant="caption" color={isTooBig ? "error" : "text.secondary"}>
        {sizeOf(file.size)}
      </Typography>
    </Box>
  );
};

export default FilePreviewDialog;
