import React, { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import ProtectRoute from "./components/auth/ProtectRoute";
import { LayoutLoader } from "./components/layout/Loaders";
import axios from "axios";
import { server } from "./constants/config";
import { useDispatch, useSelector } from "react-redux";
import { userExists, userNotExists } from "./redux/reducers/auth";
import toast, { Toaster } from "react-hot-toast";
import { SocketProvider } from "./socket";
import { isSupported, restoreAccount } from "./crypto/account";
import AppLayout from "./components/layout/AppLayout";
import api from "./redux/api/api";

const Home = lazy(() => import("./pages/Home"));
const Login = lazy(() => import("./pages/Login"));
const Chat = lazy(() => import("./pages/Chat"));
const Groups = lazy(() => import("./pages/Groups"));
const NotFound = lazy(() => import("./pages/NotFound"));

const AdminLogin = lazy(() => import("./pages/admin/AdminLogin"));
const Dashboard = lazy(() => import("./pages/admin/Dashboard"));
const UserManagement = lazy(() => import("./pages/admin/UserManagement"));
const ChatManagement = lazy(() => import("./pages/admin/ChatManagement"));
const MessagesManagement = lazy(() =>
  import("./pages/admin/MessageManagement")
);

const App = () => {
  const { user, loader } = useSelector((state) => state.auth);

  const dispatch = useDispatch();

  useEffect(() => {
    const resume = async () => {
      try {
        const { data } = await axios.get(`${server}/api/v1/user/me`, {
          withCredentials: true,
        });
        if (isSupported() && (await restoreAccount(data.user._id)))
          return dispatch(userExists(data.user));

        // Logged in, but the keys are gone (browser data was cleared).
        await axios.post(
          `${server}/api/v1/user/logout`, {}, { withCredentials: true }
        );
        toast("Please log in again to unlock your messages");
        dispatch(userNotExists());
      } catch {
        dispatch(userNotExists());
      }
    };
    resume();
  }, [dispatch]);

  // Forget the chats of whoever just logged out, or the next person to log in
  // would see them until the page is reloaded.
  useEffect(() => {
    if (!user) dispatch(api.util.resetApiState());
  }, [user, dispatch]);

  if (!isSupported())
    return (
      <p style={{ padding: "2rem" }}>
        Talksy encrypts messages in your browser, which only works over HTTPS (or
        on localhost). Please open this page with https:// in a current browser.
      </p>
    );

  return loader ? (
    <LayoutLoader />
  ) : (
    <BrowserRouter>
      <Suspense fallback={<LayoutLoader />}>
        <Routes>
          <Route
            element={
              <SocketProvider>
                <ProtectRoute user={user} />
              </SocketProvider>
            }
          >
            {/* One layout for all three, so it stays in place between pages. */}
            <Route element={<AppLayout />}>
              <Route path="/" element={<Home />} />
              <Route path="/chat/:chatId" element={<Chat />} />
              <Route path="/groups" element={<Groups />} />
            </Route>
          </Route>

          <Route
            path="/login"
            element={
              <ProtectRoute user={!user} redirect="/">
                <Login />
              </ProtectRoute>
            }
          />

          <Route path="/admin" element={<AdminLogin />} />
          <Route path="/admin/dashboard" element={<Dashboard />} />
          <Route path="/admin/users" element={<UserManagement />} />
          <Route path="/admin/chats" element={<ChatManagement />} />
          <Route path="/admin/messages" element={<MessagesManagement />} />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>

      <Toaster position="top-center" />
    </BrowserRouter>
  );
};

export default App;
