import { createContext, useContext, useEffect, useMemo } from "react";
import io from "socket.io-client";
import { server } from "./constants/config";

const SocketContext = createContext();

const getSocket = () => useContext(SocketContext);

const SocketProvider = ({ children }) => {
  const socket = useMemo(
    () => io(server, { withCredentials: true, autoConnect: false }),
    []
  );

  // Disconnects on logout, so the next login gets its own connection.
  useEffect(() => {
    socket.connect();
    return () => socket.disconnect();
  }, [socket]);

  return (
    <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
  );
};

export { SocketProvider, getSocket };
