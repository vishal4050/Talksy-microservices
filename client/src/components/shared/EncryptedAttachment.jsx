import { FileOpen as FileOpenIcon } from "@mui/icons-material";
import { Button, Skeleton, Typography } from "@mui/material";
import React, { useEffect, useState } from "react";
import { decryptFile } from "../../crypto/envelope";

// The type is written by the sender. Only these are shown on the page. Others,
// such as HTML or SVG, could run code here, so they can only be downloaded.
const SAFE_TYPES = {
  "image/png": "image",
  "image/jpeg": "image",
  "image/gif": "image",
  "image/webp": "image",
  "video/mp4": "video",
  "video/webm": "video",
  "video/ogg": "video",
  "audio/mpeg": "audio",
  "audio/wav": "audio",
  "audio/x-wav": "audio",
  "audio/ogg": "audio",
};

const EncryptedAttachment = ({ file, url }) => {
  const kind = Object.hasOwn(SAFE_TYPES, file.type) ? SAFE_TYPES[file.type] : "file";
  // Pictures load by themselves, bigger things when asked for.
  const [wanted, setWanted] = useState(kind === "image");
  const [source, setSource] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    let objectUrl;

    const load = async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await decryptFile(await response.arrayBuffer(), file);
        if (controller.signal.aborted) return;
        const type = kind === "file" ? "application/octet-stream" : file.type;
        objectUrl = URL.createObjectURL(new Blob([data], { type }));
        setSource(objectUrl);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    };
    load();

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // A message never changes, so its address is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, url]);

  const name = String(file.name || "file");

  if (failed)
    return (
      <Typography variant="body2" color="error">
        {name} could not be decrypted
      </Typography>
    );

  if (!wanted)
    return (
      <Button startIcon={<FileOpenIcon />} onClick={() => setWanted(true)}>
        {name}
      </Button>
    );

  if (!source) return <Skeleton variant="rounded" width={200} height={60} />;

  if (kind === "video") return <video src={source} width="200px" controls />;
  if (kind === "audio") return <audio src={source} controls />;

  return (
    <a href={source} download={name} style={{ color: "black" }}>
      {kind === "image" ? (
        <img
          src={source}
          alt={name}
          width="200px"
          height="150px"
          style={{ objectFit: "contain" }}
        />
      ) : (
        `Save ${name}`
      )}
    </a>
  );
};

export default EncryptedAttachment;
