# Local development

Run the app and API against a local Postgres 16 database.

## Prerequisites

- Node.js 20 or newer, and `npm install` already run.
- One of: Docker (recommended), Homebrew Postgres, or a free Neon database. See "No Docker?" below.

## Command sequence (Docker)

```bash
cp .env.example .env            # then copy the server variables into server/.env as described in .env.example
docker compose up -d --wait     # starts postgres:16-alpine on localhost:5432 and waits until it is healthy
npm run db:migrate              # applies the Drizzle migrations in db/migrations
npm run dev:server              # API on http://localhost:8787
npm run dev                     # Vite app on http://localhost:5173 (separate terminal)
```

Make sure `DATABASE_URL` is set in the environment of the server process (in `server/.env` or exported in your shell):

```
DATABASE_URL=postgres://sheguard:sheguard_local_dev@localhost:5432/sheguard
```

After changing the schema in `db/schema`, run `npm run db:generate` to create a new migration, then `npm run db:migrate`.

Stop the database with `docker compose down`. Add `-v` to also delete the data volume (this erases all local data).

## No Docker?

Docker is not installed on every machine. Pick one of these instead; the rest of the sequence is unchanged.

### Option A: Neon (free, no local install)

1. Create a free project at https://neon.tech and copy the connection string (use a separate branch for development).
2. Set `DATABASE_URL` to that string. It normally ends in `?sslmode=require`.
3. Run `npm run db:migrate`, `npm run dev:server`, `npm run dev`.

### Option B: Homebrew Postgres (macOS)

```bash
brew install postgresql@16
brew services start postgresql@16
createdb sheguard
```

Then set `DATABASE_URL=postgres://localhost:5432/sheguard` (Homebrew uses your macOS user with no password by default) and run the migrate and dev commands above. If `createdb` is not found, add `$(brew --prefix postgresql@16)/bin` to your `PATH`.

## Troubleshooting

- `ECONNREFUSED 5432`: the database is not running. Check `docker compose ps`, or `brew services list`.
- Port 5432 already in use: stop the other Postgres, or change the host port in `docker-compose.yml` and `DATABASE_URL`.
- The compose credentials are for localhost development only. Never use them for a hosted database.

## No Docker or Postgres: embedded PGlite
`npm run server:pglite` (or `npm run dev:server:pglite` with watch) starts the API with `DATABASE_URL=pglite://./.data/pglite`. Migrations are applied automatically and data is kept in `./.data/pglite` (git-ignored). Dev and test only; production uses Postgres.

The `./.data/` directory is created automatically. To test the built app against it, serve `dist/` and proxy `/api/*` to port 8787 on one origin, and set `ALLOWED_ORIGINS` to that origin (CSRF rejects other origins).
