# Änderungen für die nächste Version

Hier steht in Sätzen für Betreiber, was seit dem letzten Release (`v1.0.0`) neu ist. Das `CHANGELOG.md` erzeugt
release-please aus den Commits; diese Datei ergänzt es um das Warum und ist die Vorlage für den Text des Release-PRs
und seinen Abschnitt `### Upgrade` (`docs/release.md`). Wer eine Aufgabe abschließt, trägt sie hier im selben PR ein.
Stammt sie aus `IMPROVEMENTS.md`, verschwindet sie dort. Nach dem Release wird die Datei geleert, nur die
Überschriften bleiben.

## Neu

- **Bestimmte Docker-Container überwachen** (V1.1-06): Im Modul `docker_socket` lassen sich unter **Überwachte
  Container** Namen eintragen, `*` als Platzhalter. Läuft kein passender Container, ob beendet, pausiert oder gelöscht,
  meldet die neue Standardregel „Überwachter Container läuft nicht“ nach einer Minute (kritisch).
## Verbessert

- **Lesbare Charts bei vielen Linien** (V1.1-03, #37): eigene Legende mit begrenzter Höhe. Ein Klick blendet eine
  Linie aus. Die Werte zeigt ein Tooltip am Mauszeiger. Namen sind kürzer, ab der sechsten Linie sind die Linien
  gestrichelt, und die y-Achse hat runde Schritte.

## Behoben

## Upgrade

- Breaking Changes: keine.
- Neue Secrets oder Einstellungen: keine.
