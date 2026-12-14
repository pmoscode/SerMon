# Änderungen für die nächste Version

Hier steht in Sätzen für Betreiber, was seit dem letzten Release (`v1.0.0`) neu ist. Das `CHANGELOG.md` erzeugt
release-please aus den Commits; diese Datei ergänzt es um das Warum und ist die Vorlage für den Text des Release-PRs
und seinen Abschnitt `### Upgrade` (`docs/release.md`). Wer eine Aufgabe abschließt, trägt sie hier im selben PR ein.
Stammt sie aus `IMPROVEMENTS.md`, verschwindet sie dort. Nach dem Release wird die Datei geleert, nur die
Überschriften bleiben.

## Neu

## Verbessert

- **Update-Seite zeigt laufende Aufträge** (V1.1-05): Nach „Neu auflisten“, „Jetzt aktualisieren“, „Neu starten“
  oder einem Agent-Update zeigt das Band „In Arbeit“, wo der Auftrag steht: Er wartet auf den Agent, ist gesendet oder
  läuft, oder der Host ist nach dem Neustart noch nicht zurück. Die Seite fragt alle 5 Sekunden nach, auch nach dem
  Verlassen und Wiederkommen, und sperrt kollidierende Aktionen.
- **Lesbare Charts bei vielen Linien** (V1.1-03, #37): eigene Legende mit begrenzter Höhe. Ein Klick blendet eine
  Linie aus. Die Werte zeigt ein Tooltip am Mauszeiger. Namen sind kürzer, ab der sechsten Linie sind die Linien
  gestrichelt, und die y-Achse hat runde Schritte.

## Behoben

## Upgrade

- Breaking Changes: keine.
- Neue Secrets oder Einstellungen: keine.
