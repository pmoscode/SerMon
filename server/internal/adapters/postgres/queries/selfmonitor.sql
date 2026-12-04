-- Self-monitoring of the server (M2-24). Instance level, no tenant.

-- name: SuperadminEmails :many
SELECT email::text FROM superadmin_emails() AS email;

-- name: DatabaseSize :one
SELECT pg_database_size(current_database())::bigint AS bytes;

-- name: DatabaseJobsFailed :many
-- The jobs of TimescaleDB whose last run failed (V1-35).
SELECT job_id::integer AS job_id, job::text AS job,
       coalesce(last_success, 'epoch'::timestamptz)::timestamptz AS last_success,
       (last_success IS NULL)::boolean AS never_succeeded
FROM database_jobs_failed();

-- name: TimescaleDBVersions :one
-- The installed version of the extension and the one of the image's library (V1-35).
SELECT installed::text AS installed, available::text AS available FROM timescaledb_versions();
