import { Avatar, Box, Checkbox, Chip, List, ListItemButton, Skeleton, Stack, Typography } from "@mui/material";
import React, { useState } from "react";
import { transformImage } from "../../lib/features";
import AvatarCard from "./AvatarCard";
import FilterField from "./FilterField";

/** Pick friends for a group. selected is a list of ids. */
const FriendPicker = ({ friends = [], isLoading, selected, onChange, emptyText }) => {
  const [filter, setFilter] = useState("");

  const toggle = (id) =>
    onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);

  if (isLoading)
    return (
      <Stack spacing={1}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} variant="rounded" height={52} />
        ))}
      </Stack>
    );

  if (!friends.length)
    return (
      <Typography color="text.secondary" textAlign="center" py={2}>
        {emptyText}
      </Typography>
    );

  const shown = friends.filter(({ name }) =>
    name.toLowerCase().includes(filter.trim().toLowerCase())
  );

  return (
    <Stack spacing={1.5}>
      {selected.length > 0 && (
        <Box display="flex" flexWrap="wrap" gap={0.75}>
          {friends
            .filter(({ _id }) => selected.includes(_id))
            .map(({ _id, name, avatar }) => (
              <Chip
                key={_id}
                label={name}
                avatar={<Avatar src={transformImage(avatar)} alt="" />}
                onDelete={() => toggle(_id)}
              />
            ))}
        </Box>
      )}
      <FilterField label="Find a friend" value={filter} onChange={setFilter} />
      <List disablePadding sx={{ maxHeight: "40vh", overflowY: "auto" }}>
        {shown.map((friend) => {
          const isSelected = selected.includes(friend._id);
          return (
            <ListItemButton
              key={friend._id}
              selected={isSelected}
              onClick={() => toggle(friend._id)}
              sx={{ gap: 1.5, px: 1, borderRadius: 1 }}
            >
              <AvatarCard avatar={[friend.avatar]} name={friend.name} size={40} />
              <Typography flex={1} noWrap>
                {friend.name}
              </Typography>
              <Checkbox
                edge="end"
                checked={isSelected}
                tabIndex={-1}
                disableRipple
                inputProps={{ "aria-label": `Select ${friend.name}` }}
              />
            </ListItemButton>
          );
        })}
        {!shown.length && (
          <Typography color="text.secondary" textAlign="center" py={2}>
            No friend matches “{filter}”
          </Typography>
        )}
      </List>
    </Stack>
  );
};

export default FriendPicker;
