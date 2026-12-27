import { Button, Dialog, DialogContent, DialogTitle, List, Skeleton, Typography } from "@mui/material";
import React from "react";
import { useDispatch } from "react-redux";
import { useAsyncMutation, useErrors } from "../../hooks/hook";
import { handleOf } from "../../lib/features";
import { useAcceptFriendRequestMutation, useGetNotificationsQuery } from "../../redux/api/api";
import { setIsNotification } from "../../redux/reducers/misc";
import UserItem from "../shared/UserItem";

const Notifications = () => {
  const dispatch = useDispatch();
  const { isLoading, data, error, isError } = useGetNotificationsQuery();
  const [answerRequest, isAnswering] = useAsyncMutation(useAcceptFriendRequestMutation);

  useErrors([{ error, isError }]);

  const answer = (requestId, accept) =>
    answerRequest(accept ? "Accepting..." : "Declining...", { requestId, accept });

  const requests = data?.allRequests || [];

  return (
    <Dialog open onClose={() => dispatch(setIsNotification(false))} maxWidth="xs" fullWidth>
      <DialogTitle>Friend requests</DialogTitle>
      <DialogContent>
        {isLoading ? (
          <Skeleton variant="rounded" height={56} />
        ) : requests.length ? (
          <List disablePadding>
            {requests.map(({ sender, _id }) => (
              <UserItem key={_id} user={sender} detail={handleOf(sender) || "Wants to chat with you"}>
                <Button
                  size="small"
                  variant="contained"
                  disabled={isAnswering}
                  onClick={() => answer(_id, true)}
                >
                  Accept
                </Button>
                <Button
                  size="small"
                  color="inherit"
                  disabled={isAnswering}
                  onClick={() => answer(_id, false)}
                >
                  Decline
                </Button>
              </UserItem>
            ))}
          </List>
        ) : (
          <Typography color="text.secondary">No open friend requests.</Typography>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default Notifications;
