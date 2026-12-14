# Improvements

Auffälligkeiten aus dem Betrieb, noch nicht bewertet. Bewertete Punkte stehen als Aufgabe im Implementierungsplan
(`docs/IMPLEMENTIERUNGSPLAN.md`, „Nach v1.0“) und hier mit ihrer ID. Ist eine Aufgabe erledigt, verschwindet sie hier
und steht in `CHANGELOG-next.md`.

## Neu

- Wackeltest `TestRetention_ExpiresEachOrganizationAfterItsPeriod` (2026-12-14, einmal lokal): `seedAges` legt das Alter
  mit der Uhr von Go an, `ages` rechnet mit `now()` der Datenbank und rundet ab – läuft die Uhr des Containers etwas
  nach, ist ein Event „52 Tage“ erst 51. Abhilfe: Alter in der Datenbank setzen (`now() - interval`) oder runden.

## Eingeplant

- V1.1-04 – Ladeanzeige, wenn Charts neu laden (z. B. nach dem Umstellen des Zeitraums).
- V1.1-06 – Bestimmte Docker-Container überwachen, mit Alert, wenn einer steht oder fehlt.
- V1.1-07 – Erkennt `nginx` irrtümlich Caddy? Nein, aber nginx in Containern führt zu einem falschen Vorschlag.
- V1.1-08 – Warum ist das ntfy-Topic ein Geheimnis? Mit Absicht. Das Formular soll es erklären.
