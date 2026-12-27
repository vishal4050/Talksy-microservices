// Same as services/message-service/src/controllers.js
export const EDIT_WINDOW_MS = 15 * 60 * 1000;
export const DELETE_WINDOW_MS = 60 * 60 * 60 * 1000; // two and a half days

export const server = import.meta.env.VITE_SERVER || "http://localhost:3000";
