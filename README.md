# Talksy

End-to-end encrypted chat for friends and groups. A React client talks to seven Node.js services through one gateway. Messages and files are encrypted in the browser, so the servers store them but cannot read them.

![Node.js](https://img.shields.io/badge/Node.js-20.19+-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![MongoDB](https://img.shields.io/badge/MongoDB-8-47A248?logo=mongodb&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Quick start](#quick-start)
- [Local development](#local-development)
- [Configuration](#configuration)
- [How it works](#how-it-works)
- [API reference](#api-reference)
- [Testing](#testing)
- [Deployment](#deployment)
- [Operations](#operations)
- [Security](#security)
- [Troubleshooting](#troubleshooting)
- [Migrating from the old Talksy](#migrating-from-the-old-talksy)
- [Contributing](#contributing)

## Features

| Area | What users can do |
| --- | --- |
| Accounts | Sign up with email, phone number and a unique username, verified by a one-time code. Log in with email or phone |
| Password reset | One-time code or link by email. A personal recovery code keeps old messages readable |
| Chats | Private chats and groups of 3 to 100 people, typing indicator, online status, unread counts |
| Messages | Edit for 15 minutes, delete for everyone for 2½ days, delete for yourself at any time |
| Files | Images, audio, video and documents with a preview before sending, up to 5 files of 5 MB each |
| Privacy | End-to-end encryption, security codes to verify a contact, email and phone number hidden from others |
| Admin | Dashboard with users, chats and message statistics, never the content of messages |

## Architecture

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

| Service | Port | Responsibility | Data |
| --- | --- | --- | --- |
| `api-gateway` | 3000 | Only public entry point: sessions, CORS, rate limits, routing | Redis |
| `user-service` | 4001 | Accounts, one-time codes, public keys, search, friend requests | MongoDB `talksy_users` |
| `chat-service` | 4002 | Private chats, groups, members | MongoDB `talksy_chats` |
| `message-service` | 4003 | Encrypted messages, editing, deleting | MongoDB `talksy_messages` |
| `media-service` | 4004 | Avatars and encrypted files | Cloudinary, or disk |
| `realtime-service` | 4005 | Socket.IO: live messages, typing, online status | Redis |
| `admin-service` | 4006 | Admin login, data collected from the other services | Redis |

**Design decisions**

- **One database per service.** No service reads another one's data directly.
- **HTTP for questions, events for news.** A service calls another when it needs an answer now, for example the members of a chat. Changes are published to Redis Streams.
- **Events are not lost.** An event is confirmed only after it was handled. Failed ones are retried, and after 5 attempts moved to `talksy:events:dead`.
- **One way in.** Services only accept requests that carry an internal key, which the gateway adds.

**Technology**

| Layer | Used |
| --- | --- |
| Client | React 18, Vite, Material UI, Redux Toolkit Query, Socket.IO client, Web Crypto, Argon2id |
| Services | Node.js (ES modules), Express, Mongoose, Socket.IO, ioredis |
| Infrastructure | MongoDB, Redis, Docker Compose, nginx for the built client |
| Optional | Cloudinary (files), any SMTP server (email), Twilio (SMS) |

<details>
<summary><b>Project structure</b></summary>

```text
.
├── client/                  React app
│   └── src/
│       ├── components/      auth, dialogs, layout, shared, specific
│       ├── crypto/          keys, message encryption, trust, recovery
│       ├── pages/           login, chats, groups, admin
│       └── redux/           API calls and state
├── packages/shared/         auth, errors, event bus, logger, HTTP client, validation
├── services/
│   ├── api-gateway/
│   ├── user-service/
│   ├── chat-service/
│   ├── message-service/
│   ├── media-service/
│   ├── realtime-service/
│   └── admin-service/
├── scripts/                 setup, smoke test, migration
├── docker-compose.yml       everything, production-like
├── docker-compose.dev.yml   opens MongoDB and Redis for local development
└── Dockerfile               one image recipe for all services
```

</details>

## Quick start

The whole system in Docker, including MongoDB and Redis. You need [Docker Desktop](https://www.docker.com/products/docker-desktop/), [Node.js](https://nodejs.org/) 20.19 or newer, and an email account that can send mail by SMTP.

**1. Get the code and create the settings**

```bash
git clone https://github.com/vishal4050/Talksy-microservices.git
cd Talksy-microservices
npm run setup
```

`npm run setup` writes `.env` and `client/.env` with random secrets. It never overwrites existing files.

**2. Set up email** in `.env`. Docker runs the services in production mode, where sign up needs a working mail server:

```ini
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASSWORD=your-app-password
```

Gmail needs an [app password](https://myaccount.google.com/apppasswords) (16 letters), not your normal one. No mail server yet? Use [local development](#local-development), which prints the codes in the terminal.

**3. Start it**

```bash
docker compose up --build
```

| Open | Address |
| --- | --- |
| App | http://localhost:5173 |
| API | http://localhost:3000 |
| Admin panel | http://localhost:5173/admin, the password is `ADMIN_SECRET_KEY` in `.env` |

Stop with `docker compose down`. Your data stays in Docker volumes; `docker compose down -v` deletes it.

## Local development

The services run directly with Node.js and restart when you change a file. Only MongoDB and Redis run in Docker.

```bash
npm install
npm install --prefix client
npm run setup
npm run infra      # MongoDB and Redis
npm run dev        # all seven services
npm run client     # in a second terminal
```

Open http://localhost:5173. Without mail settings, the one-time codes appear in the `npm run dev` terminal.

To use your own databases instead of `npm run infra`, set `MONGO_URI` and `REDIS_URL` (Redis 6.2 or newer) in `.env`.

| Command | What it does |
| --- | --- |
| `npm run setup` | Creates `.env` files with random secrets |
| `npm run infra` | Starts MongoDB and Redis in Docker |
| `npm run dev` | Starts all services with automatic restart |
| `npm run dev:user` | Starts one service (`gateway`, `user`, `chat`, `message`, `media`, `realtime`, `admin`) |
| `npm run client` | Starts the React app |
| `npm run smoke` | Tests a running system from outside |
| `npm run migrate` | Copies data from the old Talksy |
| `npm run build --prefix client` | Builds the client into `client/dist` |

## Configuration

All backend settings are in `.env`. [`.env.example`](.env.example) explains every one. Services read it at startup, so restart them after a change.

| Variable | Needed | Meaning |
| --- | --- | --- |
| `INTERNAL_API_KEY` | Yes | Services trust each other with this key |
| `ADMIN_SECRET_KEY` | Yes | Password of the admin panel |
| `MONGO_URI`, `REDIS_URL` | Local development | Database addresses. Docker Compose sets its own |
| `MONGO_PASSWORD`, `REDIS_PASSWORD` | Docker | Passwords of the included databases |
| `CLIENT_URL` | Yes | Address of the web app. Other websites are refused |
| `PUBLIC_API_URL` | Yes | Public address of the gateway. `https://` makes cookies HTTPS-only |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | Production | Mail server for one-time codes |
| `CLOUDINARY_...` | Recommended in production | File storage. Empty: files are saved on disk |
| `TWILIO_...` | No | Verifies phone numbers by SMS |
| `COOKIE_SAMESITE`, `TRUST_PROXY` | Depends on hosting | See [Deployment](#deployment) |
| `AUTH_RATE_LIMIT`, `API_RATE_LIMIT` | No | Requests per IP address: 30 login attempts in 15 minutes, 600 requests a minute |

The client has one setting, `VITE_SERVER` in `client/.env`: the address of the gateway. It is built into the files, so changing it needs a new build. The `.env.example` files in `services/` are only for deploying one service on its own.

> Never commit `.env`. It is in `.gitignore`.

## How it works

### Sending a message

```mermaid
sequenceDiagram
  autonumber
  participant A as Sender's browser
  participant R as realtime-service
  participant M as message-service
  participant C as chat-service
  participant S as Redis Streams
  participant B as Receiver's browser
  A->>A: Encrypt for each member and sign
  A->>R: NEW_MESSAGE (through the gateway)
  R->>M: Save this message
  M->>C: Who is in this chat?
  C-->>M: Members
  M->>M: Check it is encrypted for exactly these people, save
  M->>S: message.created
  M-->>R: Saved
  R-->>A: Sent
  S->>R: message.created
  R->>B: NEW_MESSAGE to every open tab
  B->>B: Check signature and decrypt
```

Files take the same path, except that they are uploaded over HTTP and stored encrypted by `media-service`.

### Signing up and logging in

1. The user enters email, phone number and username. `user-service` sends a 6-digit code that works for 10 minutes.
2. The browser creates the encryption keys and derives two keys from the password with Argon2id. One proves the login. The other encrypts a backup of the private keys and never leaves the browser.
3. The server stores the account, the public keys and the encrypted backup. The login session is an HTTP-only cookie, and Redis holds only its hash.
4. The user gets a recovery code, shown once.

### Resetting a password

| | With the recovery code | Without it |
| --- | --- | --- |
| Proof | The code is enough | One-time code or link by email or SMS |
| Account, friends, groups | Stay | Stay |
| Old messages | Stay readable | Can't be read any more |
| Friends | Notice nothing | Must confirm the new security code |

### Events

| Event | Sent when | Handled by |
| --- | --- | --- |
| `friend.requested` | A friend request is sent | `realtime-service` |
| `chat.created`, `chat.renamed` | A chat is created or renamed | `realtime-service` |
| `chat.members_added`, `chat.member_removed`, `chat.member_left` | Group members change | `realtime-service` |
| `chat.deleted` | A chat is deleted | `realtime-service`, `message-service` (deletes the messages) |
| `message.created`, `message.edited`, `message.deleted`, `message.hidden` | A message changes | `realtime-service` |
| `media.orphaned` | Files are no longer needed | `media-service` (deletes the files) |
| `user.sessions_ended` | Logout or password change | `realtime-service` (disconnects at once) |
| `user.keys_changed` | Password reset without a recovery code | `realtime-service` |

If a service is down, it handles the waiting events when it is back.

## API reference

Every request goes to the gateway, `http://localhost:3000`. Requests and answers are JSON unless noted. Errors look like `{ "success": false, "message": "..." }`. "Session" means that the login cookie is needed.

<details>
<summary><b>Accounts</b>, <code>/api/v1/user</code></summary>

| Method | Path | Session | Purpose |
| --- | --- | --- | --- |
| POST | `/signup-code` | | Send codes to a new email and phone number |
| POST | `/new` | | Create an account (multipart, with avatar) |
| POST | `/identify` | | Get the login ID for an email or phone number |
| POST | `/login`, `/logout` | | Start or end a session |
| POST | `/forgot`, `/forgot/verify` | | Send and check a reset code |
| PUT | `/reset` | | New password without a recovery code |
| POST, PUT | `/recover` | | New password with a recovery code |
| POST | `/upgrade` | | Upgrade an account from the old Talksy |
| GET | `/me` | Yes | Own profile |
| PUT | `/username`, `/password`, `/recovery` | Yes | Change username, password or recovery code |
| POST, PUT | `/contact-code`, `/contact` | Yes | Verify and save email and phone number |
| POST | `/backup`, `/keys` | Yes | Own key backup, public keys of others |
| GET | `/search?name=` | Yes | Find people by name or username |
| PUT | `/sendrequest`, `/acceptrequest` | Yes | Send or answer a friend request |
| GET | `/notifications`, `/friends` | Yes | Open requests, friends |

</details>

<details>
<summary><b>Chats</b>, <code>/api/v1/chat</code></summary>

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/my`, `/my/groups` | All chats, groups I manage |
| POST | `/new` | Create a group |
| GET, PUT, DELETE | `/:id` | Details, rename, delete |
| PUT | `/addmembers`, `/removemember` | Change members (group admin) |
| DELETE | `/leave/:id` | Leave a group |

All need a session.

</details>

<details>
<summary><b>Messages</b>, <code>/api/v1/chat/message</code></summary>

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/:chatId?page=1` | 20 messages, newest page first |
| POST | `/` | Send encrypted files (multipart) |
| PUT | `/:messageId` | Edit |
| DELETE | `/:messageId` | Delete for everyone |
| PUT | `/:messageId/hide` | Delete for me |

All need a session. Text messages are sent over the socket.

</details>

<details>
<summary><b>Socket.IO events</b></summary>

| Direction | Events |
| --- | --- |
| Client to server | `NEW_MESSAGE` (answered with success or an error), `START_TYPING`, `STOP_TYPING`, `GET_ONLINE_USERS` |
| Server to client | `NEW_MESSAGE`, `NEW_MESSAGE_ALERT`, `MESSAGE_EDITED`, `MESSAGE_DELETED`, `MESSAGE_HIDDEN`, `START_TYPING`, `STOP_TYPING`, `ONLINE_USERS`, `PRESENCE`, `NEW_REQUEST`, `REFETCH_CHATS`, `ALERT`, `KEYS_CHANGED` |

</details>

<details>
<summary><b>Admin</b>, <code>/api/v1/admin</code></summary>

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/verify`, `/logout` | Start or end an admin session (15 minutes) |
| GET | `/stats`, `/users`, `/chats`, `/messages` | Dashboard data, without message content |

</details>

## Testing

```bash
npm run infra
npm run dev        # leave it running
npm run smoke      # in a second terminal
```

The smoke test signs up four throwaway users and checks the main features through the public API: login, live messages, encryption, groups, editing, deleting, password reset and access rules.

- Use it only on a development system, because it writes test data.
- It needs access to Redis (`REDIS_URL`), where it stores its own sign up codes. `npm run infra` opens Redis to your computer. The full Docker Compose setup does not.
- It uses up the login limit. Wait 15 minutes before you run it again.

There are no unit tests or automatic builds (CI) yet.

## Deployment

`docker-compose.yml` is a good starting point for one server: the databases are not reachable from outside, containers are read-only and run without extra rights, and each service gets only the secrets it uses.

**Before going live**

- [ ] Serve the app and the API over `https://`. Browsers allow encryption only on HTTPS pages (and on localhost).
- [ ] Set `CLIENT_URL` and `PUBLIC_API_URL` to the real addresses. In Docker Compose the client is built with `PUBLIC_API_URL`; elsewhere set `VITE_SERVER` when building it.
- [ ] Create new secrets with `npm run setup`. In production, services refuse to start with example or short ones.
- [ ] Set up email (`SMTP_...`), or nobody can sign up.
- [ ] Set `TRUST_PROXY` to the number of proxies in front of the gateway, usually 1. Otherwise all users share one rate limit.
- [ ] Set `COOKIE_SAMESITE=none` if the app and the API are on different domains.
- [ ] Use Cloudinary if the host deletes local files on restart, as many do.
- [ ] Expose only `client` and `api-gateway`.
- [ ] Set up backups for MongoDB. Nothing in this repository does that.

**Hosting the parts separately.** The client is a static site. Outside nginx, set the headers from [`client/nginx.conf`](client/nginx.conf) at your host too. Build a service with:

```bash
docker build --build-arg SERVICE=user-service -t talksy-user-service .
```

**Scaling.** Sessions, rate limits and events are kept in Redis, so services can run as several copies. For `realtime-service`, the load balancer needs sticky sessions. For `media-service`, use Cloudinary, because copies don't share a disk.

## Operations

| Task | How |
| --- | --- |
| Health check | `GET /health` on every service: 200 if it works, 503 if MongoDB or Redis is missing |
| Logs | `docker compose logs -f user-service`. Each line has time, service and level |
| Restart one service | `docker compose restart message-service` |
| Update | `git pull`, then `docker compose up --build -d` |
| Email status | `user-service` says at startup whether the mail server accepts the login |
| Failed events | `XRANGE talksy:events:dead - +` in Redis |

## Security

**Encryption.** Every message has its own AES-256-GCM key, wrapped for each member (ECDH P-256, HKDF) and signed by the sender (ECDSA P-256). Files, their names and their types are encrypted the same way. The code is in `client/src/crypto` and uses the browser's Web Crypto.

**Password.** It never leaves the browser. Argon2id turns it into two keys: one to log in, and one that opens the backup of the user's private keys. The server only gets the first.

**Forgotten password.** At sign up, the browser makes a recovery code and stores a second backup of the private keys, encrypted with it. The server gets a key derived from the code, never the code itself. With the code, a user can set a new password and keep all messages. Anyone who has the code can open the account, so it needs the same care as a password.

Without it, a one-time code or link sent by email or SMS proves who the user is, but it can't open the encrypted messages. The account then gets new keys: friends and groups stay, old messages can't be read any more. Friends see that the security code has changed and must confirm it before they can write.

**Usernames and private contact details.** Others see a name, picture and unique @username, never an email or phone number. Each account also has a random login ID, which the password keys depend on. The login page asks for the one that belongs to an email or phone number, and gets a made-up one if there is no account. The username can't be used to log in once an email is saved: both would lead to the same ID, and that would show which username belongs to an email.

**Fake keys.** The app remembers each person's key and blocks messages if it changes, until the user confirms the new one. The lock button in a chat shows a code to compare with the other person. New group members must be confirmed before you can write.

**Server.** Sessions can be ended at once and are stored hashed. Password attempts are limited per IP address and per account. Uploads are checked by content. In Docker, databases need a password and are not reachable from outside, and each service gets only the secrets it uses.

### Known limits

- **Someone who loses both the password and the recovery code** loses their old messages. That is the price of nobody else being able to read them. Accounts from before recovery codes existed have none until the user sets one up in the profile.
- An edited message is marked as edited by the sender's app. The server could keep showing readers the old version.
- The server still sees who writes to whom and when, message sizes, names, group names and profile pictures.
- The server delivers the web app itself. Someone who takes over the server could deliver a changed app that leaks messages. This is true for every encrypted chat that runs in a browser.
- There is no forward secrecy: whoever gets a user's private keys can read that user's older messages too. Signal avoids this by not keeping the history on the server.
- The encryption uses standard building blocks but has not been reviewed by an outside expert. Get a review before using it where lives or a lot of money depend on it.

## Troubleshooting

| Problem | Reason and solution |
| --- | --- |
| No code by email | Look at the start of the `user-service` log. "Email is not set up": fill in `SMTP_...` and restart. In development, the code is in the terminal |
| `502` at sign up, "Username and Password not accepted" in the log | Gmail needs a 16-letter app password, made in the same account as `SMTP_USER` |
| `503` at sign up | No mail server is set up in production |
| `Missing environment variable` | Run `npm run setup` |
| "Origin not allowed" (`403`) | The address in the browser is not in `CLIENT_URL` |
| "Too many attempts" (`429`) | Wait 15 minutes, or raise `AUTH_RATE_LIMIT` in development |
| "only works over HTTPS" | Open the page with `https://` or on `localhost` |
| Port is already in use | Stop the program on 3000, 4001 to 4006 or 5173 |
| MongoDB refuses the password after a new `.env` | The old database still has the old password. Restore the old `.env`, or delete the data with `docker compose down -v` |

## Migrating from the old Talksy

```bash
npm run migrate
```

This copies users, friend requests, chats and messages from the `Chattu` database of the [first version](https://github.com/vishal4050/Talksy) into the three new ones. It only reads the old database and can be run more than once. If that database is on another server, set `OLD_MONGO_URI` first.

Each user then opens **Account from the old Talksy?** on the login page once and chooses a new password, because the old one was known to the server. That creates their encryption keys.

Old messages stay readable and are marked as not end-to-end encrypted: the old app encrypted them all with one key that everybody had.

## Contributing

1. Create a branch from `main`, for example `feature/voice-messages`.
2. Keep each service independent: no access to another service's database, and shared code goes into `packages/shared`.
3. New event or socket names go into `packages/shared/src/events.js`, and socket names also into `client/src/constants/events.js`.
4. Run `npm run smoke` against your local system.
5. Open a pull request that says what changed and how you tested it.

Found a security problem? Please report it privately to the owner instead of opening a public issue.
