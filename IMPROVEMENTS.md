# Improvements

Auffälligkeiten aus dem Betrieb, noch nicht bewertet. Bewertete Punkte stehen als Aufgabe im Implementierungsplan
(`docs/IMPLEMENTIERUNGSPLAN.md`, „Nach v1.0“) und hier mit ihrer ID. Ist eine Aufgabe erledigt, verschwindet sie hier
und steht in `CHANGELOG-next.md`.

## Neu

- E2E-Host `edge-01` auf ein neueres Alpine (2026-12-16): Alpine 3.22 endet im Mai 2027. Der Name steckt in den
  Services `agent-alpine-3-22` und `pkg-alpine-3-22`, in den Demos (`web/tests/demo`) und in `deploy/e2e/repos/test.sh`;
  Renovate nimmt dort deshalb nur Digests von 3.22 (`renovate.json`). Umstieg in einer Änderung mit allen Namen.
- Wackeltest `TestRetention_ExpiresEachOrganizationAfterItsPeriod` (2026-12-14, einmal lokal): `seedAges` legt das Alter
  mit der Uhr von Go an, `ages` rechnet mit `now()` der Datenbank und rundet ab – läuft die Uhr des Containers etwas
  nach, ist ein Event „52 Tage“ erst 51. Abhilfe: Alter in der Datenbank setzen (`now() - interval`) oder runden.

## Eingeplant
