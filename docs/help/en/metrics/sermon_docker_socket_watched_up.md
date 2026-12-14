# Watched container running

Per entry under **Watched containers**: 1 if a matching container runs, else 0, also when no such container exists.
Exited, paused or restarting counts as 0. The default rule "Watched container not running" reports it after a minute.

## Reading it

From the module `docker_socket` (Docker API, read only). The label `name` is the entry as written in the settings,
also with `*` (e.g. `app-*`: 1 as long as one of the matching containers runs). If the API doesn't answer, the value is
missing; then "Docker unreachable" reports.

Metric: `sermon_docker_socket_watched_up`
