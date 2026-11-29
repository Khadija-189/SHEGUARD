# Backup and restore (documentation only)

This is guidance. No backup or restore described here was run or tested for SHEGUARD.

## Database (Neon Postgres)

- **Point-in-time restore and branching.** Neon keeps a history window (its length depends on your Neon plan). In the Neon console, open the project, choose **Branches**, and create a branch from an earlier point in time. Check the data on that branch, then point `DATABASE_URL` at it or copy the data back. Check Neon's current documentation for the history window on your plan.
- **Manual backup with `pg_dump`.** Use the direct (non-pooled) connection string:
  ```
  pg_dump --format=custom --no-owner --file=sheguard-$(date +%F).dump "$DATABASE_URL"
  ```
- **Restore with `pg_restore`** into an empty database:
  ```
  pg_restore --no-owner --dbname="$RESTORE_DATABASE_URL" sheguard-YYYY-MM-DD.dump
  ```
  Use a new Neon branch or project for the restore target, not the live database.
- **`ENCRYPTION_KEY` must be backed up separately.** Sensitive columns are encrypted with it. A database backup is unreadable without the same key. Store it in a password manager, not in the dump.

## Attachments (Vercel Blob)

Vercel Blob has no automatic backup. Download the attachment files manually (for example with the Vercel dashboard or the Blob API) and keep them with the database dump.

## User-level export and import

Each signed-in user can export and import their own data as JSON from Settings (format: [EXPORT_FORMAT.md](EXPORT_FORMAT.md)). This is a per-user copy, not a full-system backup. Imported consents are stored as revoked.
