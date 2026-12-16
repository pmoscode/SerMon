# Änderungen für die nächste Version

Hier steht in Sätzen für Betreiber, was seit dem letzten Release (`v1.1.1`) neu ist. Das `CHANGELOG.md` erzeugt
release-please aus den Commits; diese Datei ergänzt es um das Warum und ist die Vorlage für den Text des Release-PRs
und seinen Abschnitt `### Upgrade` (`docs/release.md`). Wer eine Aufgabe abschließt, trägt sie hier im selben PR ein.
Stammt sie aus `IMPROVEMENTS.md`, verschwindet sie dort. Nach dem Release wird die Datei geleert, nur die
Überschriften bleiben.

## Neu

- **Nodes mit Online-Zeiten** (V1.1-02, ADR 0048): Für Hosts, die planmäßig nur zeitweise laufen (etwa ein
  Backup-Server), tragen Admins der Gruppe auf der Node-Seite Fenster je Wochentag ein (Beginn, Dauer, Zeitzone; mit
  Bestätigung des Passworts, im Audit-Log). Der Node kommt in jedem Fenster online und darf sonst aus sein: Für ihn gibt
  es kein „Node offline“ und kein „Neustart erkannt“ mehr, stattdessen den kritischen Alert „Online-Zeit verpasst“
  (`system.node.window_missed`) am Ende eines Fensters, in dem er sich nicht gemeldet hat. In der Flotte steht er als
  „Planmäßig aus“ und zählt nicht zu den Ausfällen. Ohne Online-Zeiten ändert sich nichts. Das neue Recht
  `schedule_nodes` haben Admins.

## Verbessert

## Behoben

## Upgrade

- Die Migration 00088 ergänzt die Tabelle `nodes` um zwei Spalten (`online_windows`, `online_windows_set_at`); der Service
  `migrate` spielt sie wie gewohnt vor dem Start des Servers ein (`docker compose up -d`). Bestehende Nodes haben keine Online-Zeiten, für sie
  ändert sich nichts.
