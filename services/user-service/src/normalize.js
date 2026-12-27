import { env } from "@talksy/shared";

const COUNTRY = env("DEFAULT_COUNTRY_CODE", "91").replace(/\D/g, "");

const EMAIL = /^[^\s@<>"(),:;[\]\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** Returns the address in small letters, or null. */
export const toEmail = (value) => {
  const email = String(value ?? "").trim().toLowerCase();
  return email.length <= 254 && EMAIL.test(email) ? email : null;
};

/** "98765 43210" and "+91 98765-43210" both become "+919876543210". Or null. */
export const toPhone = (value) => {
  const text = String(value ?? "").replace(/[\s().-]/g, "");
  const phone = text.startsWith("+") ? text : `+${COUNTRY}${text.replace(/^0/, "")}`;
  const isLocal = text.startsWith("+") || text.replace(/^0/, "").length === 10;
  return isLocal && /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
};
