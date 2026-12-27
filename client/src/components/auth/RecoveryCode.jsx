import { ContentCopy as CopyIcon } from "@mui/icons-material";
import { Button, Checkbox, FormControlLabel, Paper, Stack, Typography } from "@mui/material";
import React, { useState } from "react";
import toast from "react-hot-toast";

/** Shows a new recovery code, once. */
const RecoveryCode = ({ code, onDone }) => {
  const [isSaved, setIsSaved] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Code copied");
    } catch {
      toast.error("Could not copy, please write it down");
    }
  };

  return (
    <Stack spacing={2}>
      <Typography variant="h6">Save your recovery code</Typography>
      <Typography color="text.secondary">
        If you forget your password, this code is the only way back to your account and
        messages. It is shown only now. Keep it somewhere safe, and never share it.
      </Typography>
      <Paper variant="outlined" sx={{ p: 2, bgcolor: "background.default" }}>
        <Typography
          data-testid="recovery-code"
          textAlign="center"
          fontFamily="Consolas, monospace"
          fontSize="1.15rem"
          fontWeight={600}
        >
          {code}
        </Typography>
      </Paper>
      <Button startIcon={<CopyIcon />} onClick={copy}>
        Copy code
      </Button>
      <FormControlLabel
        control={<Checkbox checked={isSaved} onChange={(e) => setIsSaved(e.target.checked)} />}
        label="I have saved this code"
      />
      <Button variant="contained" disabled={!isSaved} onClick={onDone}>
        Continue
      </Button>
    </Stack>
  );
};

export default RecoveryCode;
