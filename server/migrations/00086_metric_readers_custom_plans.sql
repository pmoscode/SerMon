-- The metric readers plan with the values of each call (test operation V1-18). As plain SQL
-- functions (SECURITY DEFINER, so never inlined) PostgreSQL planned their query without the
-- parameters, generically: a chart read every row of its range, of every series of every
-- organization, and filtered afterwards (818,450 rows and 250 ms for 8 series on two nodes; a
-- larger instance would take seconds). EXECUTE … USING plans once per call with the series and
-- the range, so the chunks are found by series (planning takes about a millisecond). The rows are
-- also filtered by the series asked directly: as a constant it reaches the compressed segments
-- (segmentby series_id) even where the planner lacks statistics, right after a compression; the
-- join with series stays the tenant check (RLS) on top.
--
-- Same signatures, owner (sermon_definer), search_path and grants.

-- +goose Up
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION metric_points_raw(p_series bigint[], p_from timestamptz, p_to timestamptz, p_step interval)
    RETURNS TABLE (series_id bigint, bucket timestamptz, avg double precision, min double precision, max double precision)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $fn$
    BEGIN
        RETURN QUERY EXECUTE $q$
            SELECT r.series_id, public.time_bucket($4, r.ts), avg(r.avg), min(r.min), max(r.max)
            FROM public.metrics_raw r
            WHERE r.series_id = ANY ($1)
              AND r.series_id IN (SELECT s.id FROM public.series s WHERE s.id = ANY ($1))
              AND r.ts >= $2 AND r.ts < $3
            GROUP BY 1, 2
            ORDER BY 1, 2
        $q$ USING p_series, p_from, p_to, p_step;
    END
    $fn$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION metric_points_1m(p_series bigint[], p_from timestamptz, p_to timestamptz, p_step interval)
    RETURNS TABLE (series_id bigint, bucket timestamptz, avg double precision, min double precision, max double precision)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $fn$
    BEGIN
        RETURN QUERY EXECUTE $q$
            SELECT m.series_id, public.time_bucket($4, m.bucket), avg(m.avg), min(m.min), max(m.max)
            FROM public.metrics_1m m
            WHERE m.series_id = ANY ($1)
              AND m.series_id IN (SELECT s.id FROM public.series s WHERE s.id = ANY ($1))
              AND m.bucket >= $2 AND m.bucket < $3
            GROUP BY 1, 2
            ORDER BY 1, 2
        $q$ USING p_series, p_from, p_to, p_step;
    END
    $fn$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION metric_points_1h(p_series bigint[], p_from timestamptz, p_to timestamptz, p_step interval)
    RETURNS TABLE (series_id bigint, bucket timestamptz, avg double precision, min double precision, max double precision)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $fn$
    BEGIN
        RETURN QUERY EXECUTE $q$
            SELECT m.series_id, public.time_bucket($4, m.bucket), avg(m.avg), min(m.min), max(m.max)
            FROM public.metrics_1h m
            WHERE m.series_id = ANY ($1)
              AND m.series_id IN (SELECT s.id FROM public.series s WHERE s.id = ANY ($1))
              AND m.bucket >= $2 AND m.bucket < $3
            GROUP BY 1, 2
            ORDER BY 1, 2
        $q$ USING p_series, p_from, p_to, p_step;
    END
    $fn$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION metric_points_raw(p_series bigint[], p_from timestamptz, p_to timestamptz, p_step interval)
    RETURNS TABLE (series_id bigint, bucket timestamptz, avg double precision, min double precision, max double precision)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
        SELECT r.series_id, public.time_bucket(p_step, r.ts), avg(r.avg), min(r.min), max(r.max)
        FROM public.metrics_raw r
        WHERE r.series_id IN (SELECT s.id FROM public.series s WHERE s.id = ANY (p_series))
          AND r.ts >= p_from AND r.ts < p_to
        GROUP BY 1, 2
        ORDER BY 1, 2
    $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION metric_points_1m(p_series bigint[], p_from timestamptz, p_to timestamptz, p_step interval)
    RETURNS TABLE (series_id bigint, bucket timestamptz, avg double precision, min double precision, max double precision)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
        SELECT m.series_id, public.time_bucket(p_step, m.bucket), avg(m.avg), min(m.min), max(m.max)
        FROM public.metrics_1m m
        WHERE m.series_id IN (SELECT s.id FROM public.series s WHERE s.id = ANY (p_series))
          AND m.bucket >= p_from AND m.bucket < p_to
        GROUP BY 1, 2
        ORDER BY 1, 2
    $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION metric_points_1h(p_series bigint[], p_from timestamptz, p_to timestamptz, p_step interval)
    RETURNS TABLE (series_id bigint, bucket timestamptz, avg double precision, min double precision, max double precision)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public
    AS $$
        SELECT m.series_id, public.time_bucket(p_step, m.bucket), avg(m.avg), min(m.min), max(m.max)
        FROM public.metrics_1h m
        WHERE m.series_id IN (SELECT s.id FROM public.series s WHERE s.id = ANY (p_series))
          AND m.bucket >= p_from AND m.bucket < p_to
        GROUP BY 1, 2
        ORDER BY 1, 2
    $$;
-- +goose StatementEnd
