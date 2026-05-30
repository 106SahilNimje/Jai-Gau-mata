# Teams Hub

An all-in-one collaboration platform for your team and clients — replace Telegram with tickets, chat, voice/video calls, and calendar scheduling.

## Features

- **Admin onboarding** — Create accounts for teammates and clients (you stay admin)
- **Tickets** — Create, assign, track status, and comment on support requests
- **Real-time chat** — Direct messages and group chats with typing indicators
- **Admin chat access** — Admins can view all conversations
- **Voice & video calls** — 1:1 and group calls via WebRTC
- **Calendar** — Schedule meetings and invite participants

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
- Deploy behind HTTPS (required for camera/microphone)
- Consider a TURN server for WebRTC behind strict NATs
- Add email notifications for tickets and meetings (future enhancement)

## Scripts

| Command         | Description                          |
|-----------------|--------------------------------------|
| `npm run dev`   | Start dev server (port 3000)         |
| `npm run build` | Build Next.js app                    |
| `npm run db:setup` | Create DB + seed admin account  |
| `npm run db:push`  | Apply Prisma schema changes     |
