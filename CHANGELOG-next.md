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

- **Charts zeigen, dass sie neu laden** (V1.1-04): Nach dem Wechsel des Zeitraums bleibt der alte Chart stehen, und ein
  schmaler Balken oben im Chart zeigt, dass neue Werte kommen, auf der Node-Seite, in Dashboards, im Kiosk und im
  Vergleich. Das automatische Nachladen flackert nicht: Der Balken erscheint erst, wenn das Laden länger als eine
  Viertelsekunde dauert.
- **ntfy-Topic leichter einrichten** (V1.1-08): Das Formular erklärt, warum das Topic ein Geheimnis ist. Auf einem
  öffentlichen Server liest mit, wer es kennt. **Zufälliges Topic** erzeugt einen langen Namen. Jedes Geheimnisfeld
  lässt sich vor dem Speichern anzeigen, um das Getippte zu prüfen oder zu kopieren. Gespeicherte Geheimnisse zeigt
  SerMon weiterhin nie.
- **Lesbare Charts bei vielen Linien** (V1.1-03, #37): eigene Legende mit begrenzter Höhe. Ein Klick blendet eine
  Linie aus. Die Werte zeigt ein Tooltip am Mauszeiger. Namen sind kürzer, ab der sechsten Linie sind die Linien
  gestrichelt, und die y-Achse hat runde Schritte.

## Behoben

## Upgrade

- Breaking Changes: keine.
- Neue Secrets oder Einstellungen: keine.
