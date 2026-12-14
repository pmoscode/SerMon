# Überwachter Container läuft

Je Eintrag unter **Überwachte Container**: 1, wenn ein passender Container läuft, sonst 0, auch wenn es keinen
solchen Container gibt. Beendet, pausiert oder beim Neustart zählt als 0. Die Standardregel
„Überwachter Container läuft nicht“ meldet das nach einer Minute.

## Einordnung

Vom Modul `docker_socket` (Docker-API, nur lesend). Label `name` ist der Eintrag, wie er in den Einstellungen steht,
auch mit `*` (etwa `app-*`: 1, solange einer der passenden Container läuft). Antwortet die API nicht, fehlt der Wert;
dann meldet „Docker nicht erreichbar“.

Metrik: `sermon_docker_socket_watched_up`
