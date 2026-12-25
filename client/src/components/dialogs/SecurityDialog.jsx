import {
  Button,
  Chip,
  Dialog,
  DialogTitle,
  Skeleton,
  Stack,
  Typography,
} from "@mui/material";
import React, { useEffect, useState } from "react";
import { getSecurityInfo, setVerified } from "../../crypto/account";

/** Security codes, to check that nobody sits between two people. */
const SecurityDialog = ({ members, onClose }) => (
  <Dialog open onClose={onClose}>
    <Stack p="2rem" spacing="1.5rem" maxWidth="26rem">
      <DialogTitle textAlign="center" p={0}>
        Verify encryption
      </DialogTitle>
      <Typography variant="body2">
        Compare the code with the other person, in person or on a call. If both of
        you see the same digits, nobody else can read your messages.
      </Typography>
      {members.map((member) => (
        <Member key={member._id} member={member} />
      ))}
      <Button onClick={onClose}>Close</Button>
    </Stack>
  </Dialog>
);

const Member = ({ member }) => {
  const [info, setInfo] = useState();
  const [error, setError] = useState("");

  useEffect(() => {
    getSecurityInfo(member._id)
      .then(setInfo)
      .catch((err) => setError(err.message));
  }, [member._id]);

  const toggle = async () => {
    await setVerified(member._id, !info.verified);
    setInfo({ ...info, verified: !info.verified });
  };

  return (
    <Stack spacing="0.5rem">
      <Stack direction="row" spacing="0.5rem" alignItems="center">
        <Typography fontWeight="600">{member.name}</Typography>
        {info?.verified && <Chip size="small" color="success" label="Verified" />}
      </Stack>
      {error ? (
        <Typography color="error">{error}</Typography>
      ) : info === undefined ? (
        <Skeleton />
      ) : info === null ? (
        <Typography variant="body2">Has not upgraded to the new Talksy yet</Typography>
      ) : (
        <>
          <Typography fontFamily="monospace" data-testid="security-code">
            {info.code}
          </Typography>
          <Button size="small" onClick={toggle} sx={{ alignSelf: "flex-start" }}>
            {info.verified ? "Remove verification" : "Codes match, mark as verified"}
          </Button>
        </>
      )}
    </Stack>
  );
};

export default SecurityDialog;
