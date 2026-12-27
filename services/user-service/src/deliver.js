// Sends emails and text messages. Without settings for them, development prints
// the text in the terminal, and production refuses.
import { ErrorHandler, env, envList, isProduction } from "@talksy/shared";
import nodemailer from "nodemailer";
import { logger } from "./clients.js";

const smtpHost = env("SMTP_HOST", "").trim();
const smtpPort = Number(env("SMTP_PORT", "587"));
const smtpUser = env("SMTP_USER", "");
const smtpPassword = env("SMTP_PASSWORD", "");
// A user name without a password counts as not set up yet.
const transport =
  smtpHost &&
  (!smtpUser || smtpPassword) &&
  nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    requireTLS: isProduction,
    auth: smtpUser ? { user: smtpUser, pass: smtpPassword } : undefined,
    connectionTimeout: 10_000,
  });
/** False in development without a mail server: emails are only printed. */
export const canMail = Boolean(transport);
const NO_MAIL = "Email is not set up: fill in SMTP_HOST, SMTP_USER and SMTP_PASSWORD in .env";

if (transport)
  transport.verify().then(
    () => logger.info(`Email works, using ${smtpHost}`),
    (error) => logger.error(`Email does NOT work, check SMTP_... in .env: ${error.message}`)
  );
else logger.info(`${NO_MAIL}. Until then, codes are printed here.`);

/** For the routes that send codes: a clear answer instead of a missing email. */
export const assertMail = () => {
  if (canMail || !isProduction) return;
  logger.error(NO_MAIL);
  throw new ErrorHandler("Emails can't be sent right now", 503);
};

const from = env("MAIL_FROM", smtpUser || "talksy@localhost");

const twilio = {
  sid: env("TWILIO_ACCOUNT_SID", ""),
  token: env("TWILIO_AUTH_TOKEN", ""),
  from: env("TWILIO_FROM", ""),
};
/** Phone numbers are only checked, and used for codes, when this is true. */
export const canText = Object.values(twilio).every(Boolean);

const clientUrl = envList("CLIENT_URL", "http://localhost:5173")[0];

const sendMail = async (to, subject, text) => {
  if (transport) {
    try {
      await transport.sendMail({ from: { name: "Talksy", address: from }, to, subject, text });
    } catch (error) {
      logger.error(`Email to a user failed: ${error.message}`);
      throw new ErrorHandler("The email could not be sent, please try again later", 502);
    }
    return;
  }
  assertMail();
  logger.info(`Email is not set up. It would say:\nTo: ${to}\n${subject}\n\n${text}\n`);
};

const sendText = async (to, body) => {
  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${twilio.sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${twilio.sid}:${twilio.token}`).toString("base64")}`,
      },
      body: new URLSearchParams({ To: to, From: twilio.from, Body: body }),
      signal: AbortSignal.timeout(10_000),
    }
  );
  if (!response.ok) throw new Error(`Twilio answered ${response.status}`);
};

const WARNING = "Never share this code. Nobody from Talksy will ask for it.";

export const sendCheckCode = (channel, to, code) =>
  channel === "phone"
    ? sendText(to, `${code} is your Talksy code. ${WARNING}`)
    : sendMail(
        to,
        `${code} is your Talksy code`,
        `Your code is ${code}. It works for 10 minutes.\n\n${WARNING}\n` +
          "If you did not ask for it, you can ignore this email."
      );

export const sendAlreadyUsed = (to) =>
  sendMail(
    to,
    "You already have a Talksy account",
    "Someone tried to use this email address for a Talksy account, but it already has one.\n\n" +
      `If that was you, log in or choose "Forgot password?" at ${clientUrl}/login\n` +
      "Otherwise you can ignore this email."
  );

export const sendResetCode = (channel, to, code, identifier) => {
  if (channel === "phone")
    return sendText(to, `${code} is your code to reset your Talksy password. ${WARNING}`);
  // After the #, so the code is never sent to a server or written to a log.
  const link = `${clientUrl}/login#${new URLSearchParams({ reset: identifier, code })}`;
  return sendMail(
    to,
    "Reset your Talksy password",
    `Open this link to choose a new password:\n${link}\n\n` +
      `Or enter this code: ${code}\n\nBoth work for 10 minutes. ${WARNING}\n` +
      "If you did not ask for this, ignore this email. Your password stays the same."
  );
};
