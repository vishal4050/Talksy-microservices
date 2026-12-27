import { createSlice } from "@reduxjs/toolkit";
import { userNotExists } from "./auth";

const initialState = {
  isNewGroup: false,
  isAddMember: false,
  isNotification: false,
  isSearch: false,
  isFileMenu: false,
  uploadingLoader: false,
};

const miscSlice = createSlice({
  name: "misc",
  initialState,
  reducers: {
    setIsNewGroup: (state, action) => {
      state.isNewGroup = action.payload;
    },
    setIsAddMember: (state, action) => {
      state.isAddMember = action.payload;
    },
    setIsNotification: (state, action) => {
      state.isNotification = action.payload;
    },
    setIsSearch: (state, action) => {
      state.isSearch = action.payload;
    },
    setIsFileMenu: (state, action) => {
      state.isFileMenu = action.payload;
    },
    setUploadingLoader: (state, action) => {
      state.uploadingLoader = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(userNotExists, () => initialState);
  },
});

export default miscSlice;
export const {
  setIsNewGroup,
  setIsAddMember,
  setIsNotification,
  setIsSearch,
  setIsFileMenu,
  setUploadingLoader,
} = miscSlice.actions;
