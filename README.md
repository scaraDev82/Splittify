# Splittify

Splittify is a shared expense tracker for trips, events, and house budgets. It uses Supabase for authentication, session persistence, and cloud data storage.

## Features

- Email/password registration and login
- Persistent authenticated sessions with protected routes
- Group creation and dashboard scoped to the logged-in user's memberships
- Email-based group invites
- Expense tracking with payer, participants, and integer-cent storage
- Automatic balance calculation for each group

## Tech stack

- React + Vite
- React Router
- Supabase Auth + Postgres

## Local setup

1. Install dependencies:

```bash
npm install
```

2. Create a `.env` file from `.env.example` and fill in your Supabase project values.

3. In Supabase SQL Editor, run [`supabase-schema.sql`](/Users/martascaramella/Code/Splittify-AI/supabase-schema.sql).

4. Start the app:

```bash
npm run dev
```

## Supabase notes

- If email confirmation is enabled in Supabase Auth, new users will need to confirm their email before password login works.
- Invites are stored by email and are accepted automatically when the invited user signs in with that email.
- Amounts are stored as integer cents in `expenses.amount_cents` and `expense_participants.share_cents`.
