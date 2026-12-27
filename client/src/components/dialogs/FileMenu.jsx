import {
  AudioFile as AudioFileIcon,
  Image as ImageIcon,
  UploadFile as UploadFileIcon,
  VideoFile as VideoFileIcon,
} from "@mui/icons-material";
import { ListItemIcon, Menu, MenuItem } from "@mui/material";
import React, { useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { setIsFileMenu } from "../../redux/reducers/misc";

const KINDS = [
  { name: "Image", Icon: ImageIcon, accept: "image/png, image/jpeg, image/gif, image/webp" },
  { name: "Audio", Icon: AudioFileIcon, accept: "audio/mpeg, audio/wav, audio/ogg" },
  { name: "Video", Icon: VideoFileIcon, accept: "video/mp4, video/webm, video/ogg" },
  { name: "File", Icon: UploadFileIcon, accept: "" },
];

/** Picks files from the device. Nothing is sent yet, onPick shows a preview. */
const FileMenu = ({ anchorE1, onPick }) => {
  const { isFileMenu } = useSelector((state) => state.misc);
  const dispatch = useDispatch();
  const inputRef = useRef(null);

  const closeFileMenu = () => dispatch(setIsFileMenu(false));

  const choose = (accept) => {
    inputRef.current.accept = accept;
    inputRef.current.click();
    closeFileMenu();
  };

  const changeHandler = (e) => {
    const files = Array.from(e.target.files);
    e.target.value = ""; // so the same file can be picked again
    if (files.length) onPick(files);
  };

  return (
    <>
      <Menu anchorEl={anchorE1} open={isFileMenu} onClose={closeFileMenu}>
        {KINDS.map(({ name, Icon, accept }) => (
          <MenuItem key={name} onClick={() => choose(accept)}>
            <ListItemIcon>
              <Icon />
            </ListItemIcon>
            {name}
          </MenuItem>
        ))}
      </Menu>
      {/* Outside the menu, which is removed from the page when it closes. */}
      <input ref={inputRef} type="file" multiple hidden onChange={changeHandler} />
    </>
  );
};

export default FileMenu;
