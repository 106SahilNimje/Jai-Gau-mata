# Teams Hub

An all-in-one collaboration platform for your team and clients — replace Telegram with tickets, chat, voice/video calls, and calendar scheduling.

## Features

- **Two-Factor Authentication (2FA) Security** — Secure email verification codes (via Nodemailer), password validation settings, rate-limited login validation (max 5 attempts), and forgot password recovery.
- **Meeting & Call Recording** — WebRTC video/audio capture, client-side Web Audio API track mixing, private file folder storage, range-streaming support (`206 Partial Content`), and short-lived signed download URLs.
- **Screen Sharing** — P2P screen sharing, presenter controls handoff, host override controls, and active presenter UI indicators.
- **File Sharing** — Dedicated file manager to share, rename, download, and delete file attachments across chat streams, ticket comments, and scheduled meetings.
- **Message Search** — Real-time search indexing and filtering by contents, uploader, date, and conversation.
- **Ticket Priority & Management** — Ticket priorities (Low, Medium, High, Urgent), bucket boards, order positioning, assignment, deadline history, and comments.
- **Dashboard Analytics** — Analytics indicators, interactive charts, and system usage statistics.
- **Read Receipts** — Real-time delivery and seen indicators for direct messages and group conversations.
- **Message Edit/Delete** — Logged editing capabilities, moderator deletion options, and delete-for-me/everyone features.
- **Activity Logs** — Security audit logging, logs search/export to CSV, role-based visibility restrictions, and IP tracking.
- **Calendar & Google Calendar Integration** — Local scheduling with participant notifications and external Google Calendar sync support.
- **Admin Onboarding & Access** — Super Admin and Admin dashboards to manage users, roles, and bypass chat access restrictions.

## Quick Start

### Prerequisites

- Node.js 18+
- npm

### Setup

```bash
cd Teams
npm install
npm run db:setup
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### Default admin login

| Field    | Value                    |
|----------|--------------------------|
| Email    | `admin@teamshub.local`   |
| Password | `admin123`               |

**Change the admin password after first login** by updating the user in the database or adding a password-change feature.

## User roles

| Role     | Capabilities                                              |
|----------|-----------------------------------------------------------|
| Admin    | Create users, view all chats, manage all tickets          |
| Teammate | Chat, calls, tickets, calendar, assign tickets            |
| Client   | Create tickets, chat with team, join scheduled meetings   |

## Workflow

1. **Sign in** as admin
2. Go to **Manage Users** → create teammate and client accounts
3. Clients log in and create **Tickets** or start **Chat**
4. Use **Calendar** to schedule meetings with participants
5. Start **voice/video calls** from any chat conversation

## Environment variables

Copy `.env` and update for production:

```
DATABASE_URL="file:./dev.db"
JWT_SECRET="your-long-random-secret"
NEXT_PUBLIC_APP_URL="http://localhost:3000"

# SMTP Mail Settings (Required for 2FA & Resets)
SMTP_HOST="smtp.mailtrap.io"
SMTP_PORT=2525
SMTP_USER="your-smtp-username"
SMTP_PASS="your-smtp-password"
SMTP_FROM="no-reply@teamshub.local"
```

For production, use PostgreSQL:

```
DATABASE_URL="postgresql://user:pass@host:5432/teamshub"
```

Update `prisma/schema.prisma` datasource provider to `postgresql`, then run `npx prisma db push`.

## Tech stack

- **Next.js 15** — App router, API routes
- **Prisma + SQLite** — Database (swap to PostgreSQL for production)
- **Socket.io** — Real-time chat and WebRTC signaling
- **WebRTC** — Peer-to-peer voice/video
- **Tailwind CSS** — UI

## Project structure

```
src/
  app/
    api/          # REST API (auth, users, tickets, chat, meetings)
    dashboard/    # Main app pages
    login/
  components/     # Sidebar, CallOverlay
  lib/            # Auth, Prisma, Socket client
server/
  index.ts        # Custom server (Next.js + Socket.io)
prisma/
  schema.prisma   # Data models
```

## Production notes

- Set a strong `JWT_SECRET`
- Use PostgreSQL instead of SQLite
- Configure active SMTP credentials in `.env` for 2FA validation and password recovery
- Deploy behind HTTPS (required for camera/microphone access and WebRTC recording features)
- Consider a TURN server for WebRTC behind strict NATs

## Scripts

| Command         | Description                          |
|-----------------|--------------------------------------|
| `npm run dev`   | Start dev server (port 3000)         |
| `npm run build` | Build Next.js app                    |
| `npm run db:setup` | Create DB + seed admin account  |
| `npm run db:push`  | Apply Prisma schema changes     |
| `npx ts-node src/lib/test-2fa.ts` | Run 2FA Integration Tests |
| `npx ts-node src/lib/test-recordings.ts` | Run Meeting Recording Integration Tests |
