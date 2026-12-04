-- Self-monitoring of the jobs of TimescaleDB (V1-35, ADR 0027 addendum): in the test operation every
-- job failed for hours after a new image of the database, unnoticed (ADR 0046). The views of
-- timescaledb_information and pg_available_extensions are readable by every role; these functions
-- give the application role a fixed view on them (security invoker, no rights of their own).

-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION database_jobs_failed()
    RETURNS TABLE (job_id integer, job text, last_success timestamptz)
    LANGUAGE sql STABLE
    SET search_path = pg_catalog, public
    AS $$
        -- TimescaleDB writes -infinity for "never succeeded".
        SELECT j.job_id, j.proc_name::text || coalesce(' (' || j.hypertable_name::text || ')', ''),
               nullif(s.last_successful_finish, '-infinity')
        FROM timescaledb_information.jobs j
        JOIN timescaledb_information.job_stats s ON s.job_id = j.job_id
        WHERE s.last_run_status = 'Failed'
        ORDER BY j.job_id
    $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION timescaledb_versions()
    RETURNS TABLE (installed text, available text)
    LANGUAGE sql STABLE
    SET search_path = pg_catalog
    AS $$
        SELECT e.extversion::text, a.default_version::text
        FROM pg_extension e
        JOIN pg_available_extensions a ON a.name = e.extname
        WHERE e.extname = 'timescaledb'
    $$;
-- +goose StatementEnd

REVOKE ALL ON FUNCTION database_jobs_failed() FROM PUBLIC;
REVOKE ALL ON FUNCTION timescaledb_versions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION database_jobs_failed() TO sermon_app;
GRANT EXECUTE ON FUNCTION timescaledb_versions() TO sermon_app;

-- +goose Down
DROP FUNCTION timescaledb_versions();
DROP FUNCTION database_jobs_failed();
