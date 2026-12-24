# Improvements

Auffälligkeiten aus dem Betrieb, noch nicht bewertet. Bewertete Punkte stehen als Aufgabe im Implementierungsplan
(`docs/IMPLEMENTIERUNGSPLAN.md`, „Nach v1.0“) und hier mit ihrer ID. Ist eine Aufgabe erledigt, verschwindet sie hier
und steht in `CHANGELOG-next.md`.

## Neu

- Prüfsummen der Werkzeuge in `release.yml` erst im Release geprüft (2026-12-16): Renovate hob `COSIGN_VERSION` auf
  v3.1.6 ohne `COSIGN_SHA256` (der Hinweis steht nur im PR-Text); `release.yml` scheiterte erst nach dem Tag `v1.1.0`,
  der sich nicht mehr verschieben lässt. Abhilfe: ein Check in `ci.yml` (nur bei Änderungen an `release.yml`), der
  cosign, syft und slsa-verifier lädt und die Prüfsummen vergleicht, oder diese Updates nur mit Freigabe im Dashboard.
- E2E-Host `edge-01` auf ein neueres Alpine (2026-12-16): Alpine 3.22 endet im Mai 2027. Der Name steckt in den
  Services `agent-alpine-3-22` und `pkg-alpine-3-22`, in den Demos (`web/tests/demo`) und in `deploy/e2e/repos/test.sh`;
  Renovate nimmt dort deshalb nur Digests von 3.22 (`renovate.json`). Umstieg in einer Änderung mit allen Namen.
- Wackeltest `TestRetention_ExpiresEachOrganizationAfterItsPeriod` (2026-12-14, einmal lokal): `seedAges` legt das Alter
  mit der Uhr von Go an, `ages` rechnet mit `now()` der Datenbank und rundet ab – läuft die Uhr des Containers etwas
  nach, ist ein Event „52 Tage“ erst 51. Abhilfe: Alter in der Datenbank setzen (`now() - interval`) oder runden.
- `just lint-ci` lokal rot mit shellcheck 0.12 (2026-12-16): actionlint ruft das installierte shellcheck auf, und 0.12
  meldet SC2337 („In pipefail mode, the exit code of grep -q … is subject to a race“) in `release-please.yml:48`,
  `release.yml:79` und `release.yml:450` (auch auf `main`); CI hat eine ältere Version und ist grün. Abhilfe: die
  Pipes mit `grep -q` umbauen (Eingabe über `<<<` bzw. eine Variable) oder die Version von shellcheck für `lint-ci`
  pinnen, damit lokal und CI dasselbe prüfen.
- Online-Zeiten und Updates (2026-12-16, V1.1-02, ADR 0048): Der Rollout überspringt Nodes, die offline sind. Ein Node,
  dessen Online-Zeiten sich nie mit dem Fenster der Update-Richtlinie seiner Gruppe überschneiden, bekommt nie
  automatische Updates, und nichts zeigt das an (nur die Hilfe erklärt es). Abhilfe: die Überschneidung serverseitig
  prüfen (`domain/schedule`, zwei Wochen voraus) und an Node und Richtlinie zeigen, oder Updates beim nächsten Start
  nachholen.

- `just dev` mit leerer Datenbank (2026-12-23, beim Aufbau einer Testumgebung aus `deploy/dev/compose.yaml`): Als
  Superuser `sermon` scheitert Migration 13 mit TimescaleDB 2.32.3 (`permission denied to run background job as
  superuser "sermon"`); als `sermon_owner` läuft sie. `just dev` selbst ist damit noch nicht nachgestellt; vorhandene
  Dev-Datenbanken betrifft es nicht. Abhilfe: `just dev` wie die Produktion als `sermon_owner` migrieren lassen.

## Eingeplant
