# Änderungen für die nächste Version

Hier steht in Sätzen für Betreiber, was seit dem letzten Release (`v1.1.1`) neu ist. Das `CHANGELOG.md` erzeugt
release-please aus den Commits; diese Datei ergänzt es um das Warum und ist die Vorlage für den Text des Release-PRs
und seinen Abschnitt `### Upgrade` (`docs/release.md`). Wer eine Aufgabe abschließt, trägt sie hier im selben PR ein.
Stammt sie aus `IMPROVEMENTS.md`, verschwindet sie dort. Nach dem Release wird die Datei geleert, nur die
Überschriften bleiben.

## Neu

## Verbessert

## Behoben

- **TimescaleDB 2.32.3:** Die Datenbank läuft auf dem neuen Image. Ab TimescaleDB 2.32.2 startet der Scheduler keine
  Jobs eines Superusers mehr, wenn die Datenbank einer normalen Rolle gehört; die eigenen Jobs der Erweiterung wären
  dauerhaft gescheitert (`permission denied to run background job as superuser`, das Self-Monitoring hätte gewarnt).
  Der Health-Check von `postgres` übergibt sie jetzt an den Eigentümer der Datenbank (V1.1-01, ADR 0046).

## Upgrade

- Das Image der Datenbank wechselt auf TimescaleDB 2.32.3. Nach `docker compose pull && docker compose up -d` hebt der
  Health-Check von `postgres` die Erweiterung an und übergibt die Jobs von Superusern an `sermon_owner`; das dauert
  Sekunden, `migrate` und der Server warten darauf. Wer eine eigene Compose betreibt, übernimmt vorher das neue
  `postgres/health.sh` – sonst scheitern die eigenen Jobs von TimescaleDB nach dem Update.
