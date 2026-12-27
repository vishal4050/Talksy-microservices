import { useEffect, useMemo, useRef, useState } from "react";
import { readMessage } from "../crypto/account";

const PENDING = { text: "Decrypting...", files: [], notice: true, isPending: true };

/**
 * Decrypts messages and returns [{ message, body }].
 * Copies are dropped: the server could send the same message twice.
 * When the content of a message changes, it was edited and is decrypted again.
 */
export const useDecryptedMessages = (allMessages, chatId) => {
  // Right after switching chats the list still holds the previous chat.
  const messages = useMemo(
    () => allMessages.filter((message) => message.chat === chatId),
    [allMessages, chatId]
  );
  const [bodies, setBodies] = useState({});
  const started = useRef(new Map()); // message ID -> content

  useEffect(() => {
    for (const message of messages) {
      const { _id, content } = message;
      if (message.body || started.current.get(_id) === content) continue;
      started.current.set(_id, content);
      readMessage(message, chatId, { live: message.live }).then((body) => {
        if (started.current.get(_id) !== content) return; // edited again since
        setBodies((prev) => {
          // An edit must carry the signed ID of the message it replaces, or the
          // server could swap one message for another.
          const isSwapped = prev[_id]?.mid && prev[_id].mid !== body.mid;
          return isSwapped ? prev : { ...prev, [_id]: body };
        });
      });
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
