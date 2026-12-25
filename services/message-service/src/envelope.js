import { ErrorHandler } from "@talksy/shared";

// Message text (4000 characters) plus one wrapped key for up to 100 members.
export const MAX_ENVELOPE = 64 * 1024;

const isBase64 = (value, max) =>
  typeof value === "string" && value.length <= max && /^[A-Za-z0-9+/]+=*$/.test(value);

/**
 * The server cannot read messages, but it can check that a message is
 * encrypted, and for exactly the current members: nobody who was removed, and
 * nobody forgotten. See client/src/crypto/envelope.js for the format.
 */
export const assertEnvelope = (content, chat) => {
  let envelope;
  try {
    envelope = JSON.parse(content);
  } catch {
    // handled below
  }

  const valid =
    envelope?.v === 2 &&
    isBase64(envelope.mid, 24) &&
    isBase64(envelope.iv, 16) &&
    isBase64(envelope.ct, MAX_ENVELOPE) &&
    isBase64(envelope.sig, 88) &&
    envelope.keys !== null &&
    typeof envelope.keys === "object" &&
    Object.values(envelope.keys).every((key) => isBase64(key, 100));
  if (!valid) throw new ErrorHandler("Message is not encrypted", 400);

  const recipients = Object.keys(envelope.keys);
  if (
    recipients.length !== chat.members.length ||
    !chat.members.every((id) => Object.hasOwn(envelope.keys, id))
  )
    throw new ErrorHandler("Members changed, please send it again", 409);
};
