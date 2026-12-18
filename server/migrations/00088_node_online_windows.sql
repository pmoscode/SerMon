-- Online windows of nodes (V1.1-02, ADR 0048): weekly windows in which a node that runs only at
-- times comes online, e.g. a backup server at night. They replace its offline and reboot alerts by
-- an alert at the end of a window without contact. The server validates the windows
-- (domain/schedule); the database keeps the shape and an upper bound. The nodes table already has
-- row-level security, so the windows are as isolated as the nodes. online_windows_set_at: windows
-- that began before the last change don't count.

-- +goose Up
ALTER TABLE nodes
    ADD COLUMN online_windows jsonb NOT NULL DEFAULT '[]'
        CHECK (jsonb_typeof(online_windows) = 'array' AND jsonb_array_length(online_windows) <= 14
               AND octet_length(online_windows::text) <= 4096),
    ADD COLUMN online_windows_set_at timestamptz;

-- +goose Down
ALTER TABLE nodes DROP COLUMN online_windows_set_at, DROP COLUMN online_windows;
