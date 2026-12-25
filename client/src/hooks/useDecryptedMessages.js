import { useEffect, useMemo, useRef, useState } from "react";
import { readMessage } from "../crypto/account";

const PENDING = { text: "Decrypting...", files: [], notice: true };

/**
 * Decrypts messages and returns [{ message, body }].
 * Copies are dropped: the server could send the same message twice.
 */
export const useDecryptedMessages = (allMessages, chatId) => {
  // Right after switching chats the list still holds the previous chat.
  const messages = useMemo(
    () => allMessages.filter((message) => message.chat === chatId),
    [allMessages, chatId]
  );
  const [bodies, setBodies] = useState({});
  const started = useRef(new Set());

  useEffect(() => {
    for (const message of messages) {
      if (message.body || started.current.has(message._id)) continue;
      started.current.add(message._id);
      readMessage(message, chatId, { live: message.live }).then((body) =>
        setBodies((prev) => ({ ...prev, [message._id]: body }))
      );
    }
  }, [messages, chatId]);

  return useMemo(() => {
    const seen = new Set();
    return messages.flatMap((message) => {
      const body = message.body || bodies[message._id] || PENDING;
      const ids = [message._id, body.mid && `${message.sender._id}:${body.mid}`];
      if (ids.some((id) => id && seen.has(id))) return [];
      ids.forEach((id) => id && seen.add(id));
      return [{ message, body }];
    });
  }, [messages, bodies]);
};
