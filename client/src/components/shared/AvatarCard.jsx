import { Avatar, Badge, Box } from "@mui/material";
import React from "react";
import { transformImage } from "../../lib/features";

/** One picture for a person, up to three overlapping ones for a group. */
const AvatarCard = ({ avatar = [], name = "", size = 48, isOnline = false }) => {
  const pictures = avatar.slice(0, 3);
  const small = pictures.length > 1;
  const width = small ? size * 0.66 : size;
  const spots = [
    { top: 0, left: 0 },
    { bottom: 0, right: 0 },
    { bottom: 0, left: 0 },
  ];

  return (
    <Badge
      overlap="circular"
      variant="dot"
      color="success"
      invisible={!isOnline}
      anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      sx={{ "& .MuiBadge-dot": { width: 12, height: 12, borderRadius: 6, border: "2px solid white" } }}
    >
      <Box sx={{ width: size, height: size, position: "relative", flexShrink: 0 }}>
        {(small ? pictures : [pictures[0]]).map((url, index) => (
          <Avatar
            key={index}
            src={transformImage(url, size * 2)}
            alt=""
            sx={{
              width,
              height: width,
              fontSize: width * 0.45,
              bgcolor: "primary.main",
              position: "absolute",
              ...spots[index],
              ...(small && { border: "2px solid white" }),
            }}
          >
            {name.charAt(0).toUpperCase() || undefined}
          </Avatar>
        ))}
      </Box>
    </Badge>
  );
};

export default AvatarCard;
