# Talksy microservices

The [Talksy](https://github.com/vishal4050/Talksy) chat app, split into seven backend services. Messages and files are end-to-end encrypted: the server stores them but cannot read them.

```mermaid
flowchart LR
  client[React client :5173] -->|REST + WebSocket| gateway[api-gateway :3000]
  gateway --> user[user-service :4001]
  gateway --> chat[chat-service :4002]
  gateway --> message[message-service :4003]
  gateway --> media[media-service :4004]
  gateway --> realtime[realtime-service :4005]
  gateway --> admin[admin-service :4006]
  user --> udb[(talksy_users)]
  chat --> cdb[(talksy_chats)]
  message --> mdb[(talksy_messages)]
  media --> files[(Cloudinary or disk)]
  user & chat & message <-.events.-> redis{{Redis Streams}}
  redis -.events.-> realtime & media
```

| Service | Job |
| --- | --- |
| `api-gateway` | Only public entry point. Checks the login session, CORS, rate limits, forwards requests |
| `user-service` | Sign up, login, public keys, profile, search, friend requests |
| `chat-service` | Private chats, groups, members |
| `message-service` | Encrypted messages and attachments |
| `media-service` | Stores encrypted files and avatars in Cloudinary, or on disk if Cloudinary is not set up |
| `realtime-service` | Socket.IO: live messages, typing, online status, alerts |
| `admin-service` | Admin panel data, collected from the other services |
| `packages/shared` | Code all services use: auth, errors, event bus, HTTP client |

## Run it with Docker

You need Docker Desktop, and Node.js 20.19 or newer for the first command.

```bash
npm run setup                # creates .env and client/.env with random secrets
docker compose up --build
```

Open http://localhost:5173. MongoDB and Redis are included.

No Node.js? Copy `.env.example` to `.env` yourself and replace every `change_me_...` value: at least 24 random characters, and the same value wherever the same name appears.

## Run it without Docker for the services

```bash
npm install
npm install --prefix client
npm run setup
npm run infra                # MongoDB and Redis in Docker, or use your own
npm run dev                  # all seven services
npm run client               # in a second terminal
```

To use MongoDB Atlas or your own MongoDB, set `MONGO_URI` in `.env`. For your own Redis (6.2 or newer), set `REDIS_URL`.

Check that everything works: `npm run smoke`. It creates test users, so use it only on a development setup. It also uses up the login limit: wait 15 minutes before running it again.

## Environment variables

- `.env.example`: every backend setting, with explanations. This is the one you normally need.
- `client/.env.example`: settings for the React app.
- `services/*/.env.example`: only for deploying one service on its own.

### Email and text messages

Sign up and "Forgot password?" send one-time codes. Set `SMTP_HOST`, `SMTP_USER` and `SMTP_PASSWORD` in `.env` to send them by email. Any mail provider works; with Gmail, use an [app password](https://myaccount.google.com/apppasswords). **Until then, `npm run dev` prints the codes in its terminal**, and in production (and Docker Compose) sign up does not work.

When the server starts it says in the terminal whether email works.

Phone numbers are always asked for and can be used to log in. They are only checked with an SMS code, and used for password codes, if the `TWILIO_...` settings are filled in too.

The admin panel is at http://localhost:5173/admin. The password is `ADMIN_SECRET_KEY` in `.env`.

## Bring over data from the old Talksy

```bash
npm run migrate
```

This copies users, friend requests, chats and messages from the old `Chattu` database into the three new ones. It only reads the old database and can be run more than once. If the old database is on another server, set `OLD_MONGO_URI` first.

Each user then opens **Account from the old Talksy?** on the login page once and chooses a new password. That creates their encryption keys. A new password is needed because the old one was known to the server.

Old messages stay readable and are marked as not end-to-end encrypted: the old app encrypted them all with one key that everybody had.

## How a message travels

1. The browser encrypts the message for each member and sends `NEW_MESSAGE` over the socket to `realtime-service`.
2. `realtime-service` passes it to `message-service`, which asks `chat-service` for the members, checks that the message is encrypted for exactly these people, then saves it.
3. `message-service` publishes `message.created` to Redis.
4. `realtime-service` receives the event and sends it to every open tab of every member. Their browsers check the signature and decrypt it.

Editing works the same way with `message.edited`. The sender can edit a message for 15 minutes (`EDIT_WINDOW_MS` in `message-service` and in `client/src/constants/config.js`). An edit is encrypted only for people who could already read the original.

"Delete for everyone" (`message.deleted`) removes the text and files from the database and leaves a note. It works for two and a half days (`DELETE_WINDOW_MS`). "Delete for me" hides the message for one person at any time.

Deleting a chat works the same way: `chat.deleted` makes `message-service` delete the messages, and `media.orphaned` makes `media-service` delete the files. If a service is down, it handles the events when it is back.

## Deploying

- Set `CLIENT_URL` and `PUBLIC_API_URL` to your real addresses, and `VITE_SERVER` when building the client.
- HTTPS is required. Browsers only allow encryption on `https://` pages (and on localhost). With an `https://` address in `PUBLIC_API_URL`, cookies become HTTPS-only by themselves.
- If the client and API are on different domains, set `COOKIE_SAMESITE=none`.
- Set `TRUST_PROXY=1` behind a load balancer or a host such as Render, otherwise all users share one rate limit.
- Expose only `api-gateway` and `client`. If services talk to each other over a public network, use `https://` service addresses.
- Outside nginx (Vercel, Netlify), set the headers from `client/nginx.conf` there too.
- Use Cloudinary, because most hosts delete local files on restart.
- `realtime-service` can run as several copies. With more than one, the load balancer needs sticky sessions.

## Security

**Encryption.** Every message has its own AES-256-GCM key, wrapped for each member (ECDH P-256, HKDF) and signed by the sender (ECDSA P-256). Files, their names and their types are encrypted the same way. The code is in `client/src/crypto` and uses the browser's Web Crypto.

**Password.** It never leaves the browser. Argon2id turns it into two keys: one to log in, and one that opens the backup of the user's private keys. The server only gets the first.

**Forgotten password.** At sign up, the browser makes a recovery code and stores a second backup of the private keys, encrypted with it. The server gets a key derived from the code, never the code itself. With the code, a user can set a new password and keep all messages. Anyone who has the code can open the account, so it needs the same care as a password.

Without it, a one-time code or link sent by email or SMS proves who the user is, but it can't open the encrypted messages. The account then gets new keys: friends and groups stay, old messages can't be read any more. Friends see that the security code has changed and must confirm it before they can write.

**Usernames and private contact details.** Others see a name, picture and unique @username, never an email or phone number. Each account also has a random login ID, which the password keys depend on. The login page asks for the one that belongs to an email or phone number, and gets a made-up one if there is no account. The username can't be used to log in once an email is saved: both would lead to the same ID, and that would show which username belongs to an email.

**Fake keys.** The app remembers each person's key and blocks messages if it changes, until the user confirms the new one. The lock button in a chat shows a code to compare with the other person. New group members must be confirmed before you can write.

**Server.** Sessions can be ended at once and are stored hashed. Password attempts are limited per IP address and per account. Uploads are checked by content. In Docker, databases need a password and are not reachable from outside, and each service gets only the secrets it uses.

### What it does not protect

- **Someone who loses both the password and the recovery code** loses their old messages. That is the price of nobody else being able to read them. Accounts from before recovery codes existed have none until the user sets one up in the profile.
- An edited message is marked as edited by the sender's app. The server could keep showing readers the old version.
- The server still sees who writes to whom and when, message sizes, names, group names and profile pictures.
- The server delivers the web app itself. Someone who takes over the server could deliver a changed app that leaks messages. This is true for every encrypted chat that runs in a browser.
- There is no forward secrecy: whoever gets a user's private keys can read that user's older messages too. Signal avoids this by not keeping the history on the server.
- The encryption uses standard building blocks but has not been reviewed by an outside expert. Get a review before using it where lives or a lot of money depend on it.
