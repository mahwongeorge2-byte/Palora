# Palora

A creative writing and emotional-expression platform with three spaces:

- **Private Space** — poems, letters, journal entries, and drafts. Private by default.
- **Community Space** — work a writer deliberately chooses to publish.
- **Challenge Space** — creative prompts and writing challenges.

## Product principles

- Private writing is never automatically published.
- Recognition should value creativity, originality, meaning, and quality rather than likes or follower counts.
- Creator XP is recorded separately from popularity metrics.
- Safety-related features require a clear, consent-aware design before implementation.

## Stack

- Vanilla JavaScript modules and CSS
- Supabase Auth and Postgres with Row Level Security
- Vercel static hosting and a small configuration function

The Supabase browser client uses only the project URL and publishable key. Never expose a Supabase secret or service-role key in browser code.

## Vercel environment variables

Set these in the Vercel project:

- `SUPABASE_URL` — Supabase project URL
- `SUPABASE_PUBLISHABLE_KEY` — Supabase publishable key

The `/api/config` endpoint returns only these public client settings. It never returns a service-role key.

## Current foundation

The initial database schema includes profiles, entries, challenges, and XP events. Row Level Security is enabled on every table. Entry policies allow a writer to read all of their own work, while other users can read only entries deliberately published to the community or challenge space.

## Next milestones

1. Configure the Vercel environment variables and connect the Git repository.
2. Verify account creation and sign-in.
3. Test private entry save, edit, and delete with a second account to confirm isolation.
4. Build challenge submissions and the creator-recognition workflow.
5. Add community discovery and interaction without turning popularity into the scoring system.
