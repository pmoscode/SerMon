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

- **Rückmeldung bei Aktionen und Aktualisierung im Hintergrund** (V1.1-10): Jede Schaltfläche, die etwas beim Server
  auslöst (Speichern, Löschen, Aktivieren, Abbrechen …), zeigt einen Spinner, bis die Antwort da ist; bisher wurde sie
  nur blasser. Die Update-Seite (Rollouts und Nodes, alle 5 s während eines Rollouts), die Module auf der Node-Seite,
  der Rollover der Agent-CA, die Zustellungen der Benachrichtigungen (alle 5 s, solange eine wartet) und das
  Security-Dashboard laden von selbst nach und zeigen dabei kurz „Aktualisiert …“ – ohne die Seite neu zu laden oder
  zu verlassen. Im verborgenen Tab wird nicht nachgeladen, beim Zurückkehren sofort. Die Einstellung der
  Zwei-Faktor-Pflicht zeigt beim Öffnen „Lädt …“.
- **Werte beim Überfahren in allen Diagrammen** (V1.1-11): Wie die Zeitreihen zeigen jetzt auch das Log-Histogramm,
  das Chart der fehlgeschlagenen Logins, die kleinen Verläufe in Flotte, Kapazität und Stat-Widgets und die Heatmap
  unter dem Mauszeiger Zeitpunkt bzw. Zeitraum und Wert (je Schweregrad bzw. Node). Ziehen zum Zoomen bleibt.
- **Übersichtlichere Seiten** (V1.1-12): Dichte Seiten sind in Abschnitte gegliedert. Auf der Node-Seite teilt sich
  der Reiter Updates in Updates, Agent und Läufe. Security und Logs zeigen die Filter in einer abgesetzten Leiste, Security dazu die Abschnitte Überblick und
  Events. Auf der Seite Updates steht „Updates pausieren“ bei den Update-Policies, der Hinweis auf eine Pause bleibt
  oben. Bei den Kanälen sind Abschalten und Löschen von den übrigen Aktionen abgesetzt. Die Zeitraum-Leiste im Reiter
  Module erscheint erst, wenn ein Modul läuft.
- **Reiter in der Adresse** (V1.1-13): Alerts, Benachrichtigungen, Organisation und die Node-Seite merken sich den
  offenen Reiter in der URL (`?tab=…`). Neu laden, Lesezeichen und geteilte Links öffnen denselben Reiter.
- **Filter in der Adresse** (V1.1-15): Suche, Gruppe, Zustand und Tag der Flotte und der Alerts stehen wie bei Logs und
  Security in der URL. Die gefilterte Liste übersteht das Neuladen und lässt sich als Link teilen.
- **Neue Farben** (V1.1-14): Die Oberfläche hat mit Indigo eine Hauptfarbe, hell und dunkel. Sie zeigt die wichtigste
  Aktion einer Ansicht, die offene Seite in der Navigation und alles Ausgewählte (Reiter, Zeitraum, Filter). Rot steht
  nur noch für Löschen und Kritisches, „Löschen“ ist deshalb überall rot. „Quittieren“ ist nicht mehr gefüllt, damit
  viele Alerts ruhiger wirken. Kontraste von Löschen-Knöpfen und grauem Text sind besser.
- **Alerts kompakt und gesammelt quittieren** (V1.1-16): Ein Alert ist eine Zeile statt einer Karte. Alerts derselben
  Regel stehen in einem Bündel mit Zahl, Hosts und jüngstem Zeitpunkt; ab vier Alerts ist es eingeklappt. „Alle
  quittieren“ bearbeitet ein Bündel in einem Schritt, etwa „Enrollment-Token benutzt“ nach der Installation vieler Nodes.
  Die Kanäle bekommen das gruppiert, wie es die Policy festlegt.
- **Flotte ohne Doppelungen** (V1.1-16): Jeder Node steht einmal da, auffällige zuerst und mit den Namen ihrer offenen
  Alerts auf der Kachel. Die Zahl der Befunde steht nur noch im Lagebild; haben mindestens drei Nodes denselben offenen
  Alert, nennt es ihn einmal. Der CPU-Verlauf ist beschriftet, die Tabelle zeigt offene Alerts neben dem Status.
- **Eine Seite je Gruppe** (V1.1-17): Module, Logs und Updates einer Gruppe stehen zusammen unter „Organisation →
  Gruppen → Einstellungen“ statt an drei Stellen. Sichtbar sind die eingerichteten Module, die übrigen hinter „Weitere
  Module“. „Organisation → Logs“ regelt, was für alle Gruppen gilt.
- **Stummschalten an einem Ort** (V1.1-17): Der Reiter „Silences“ der Alerts heißt „Stummschalten“ und enthält jetzt auch
  die Wartungsfenster, die bisher unter „Benachrichtigungen“ standen.
- **Klarere Namen** (V1.1-17): „Organisationen“ im Menü der Superadmins heißt „Instanz“ (Organisationen und Agent-CA),
  „Sicherheit“ im Kontomenü „Kontosicherheit“ und in der Organisation „Anmeldung“. „Security“ meint nur noch die Ereignisse.
- **Schlanker Kopf der Node-Seite** (V1.1-17): Tags und Online-Zeiten stehen dort nur noch, wenn es sie gibt. Bearbeitet
  werden sie im Reiter „Verwalten“ (bisher „Identität“), zusammen mit Gruppe, Schlüssel, Deaktivieren und Löschen.

## Behoben

- **Oberfläche auf dem Smartphone** (V1.1-13): Keine Seite ist mehr breiter als der Bildschirm (ab 320 px); die Suche
  in der Kopfzeile, Diagramme, der Zeitraum und Schaltflächen passen sich an, breite Tabellen scrollen in ihrem Rahmen.
  Auf der Node-Seite verdecken die Reiter den Zeitraum nicht mehr.
- **Zeit in Alerts** (V1.1-13): „Ereignis um“ steht in der Zeitzone des Browsers statt als UTC-Text.
- **Symbol im Browser-Tab** (V1.1-13): SerMon hat ein eigenes statt des Logos von Svelte.
- **TimescaleDB 2.32.3:** Die Datenbank läuft auf dem neuen Image. Ab TimescaleDB 2.32.2 startet der Scheduler keine
  Jobs eines Superusers mehr, wenn die Datenbank einer normalen Rolle gehört; die eigenen Jobs der Erweiterung wären
  dauerhaft gescheitert (`permission denied to run background job as superuser`, das Self-Monitoring hätte gewarnt).
  Der Health-Check von `postgres` übergibt sie jetzt an den Eigentümer der Datenbank (V1.1-01, ADR 0046) und lässt
  den Scheduler die übergebenen Jobs gleich neu laden; sonst startete er sie bis zum nächsten Neustart von `postgres`
  weiter als Superuser (V1.1-09).

## Upgrade

- Von 1.1.1 direkt auf 1.2.0; die Kandidaten 1.2.0-rc.1 und -rc.2 müssen nicht dazwischen. Wer schon 1.2.0-rc.2 betreibt,
  hat nichts weiter zu tun.
- Breaking Changes: keine. Umgezogen sind nur Orte in der Oberfläche: Wartungsfenster stehen unter „Alerts →
  Stummschalten“, Module, Logs und Updates einer Gruppe unter „Organisation → Gruppen → Einstellungen“.
- Neue Secrets oder Einstellungen: keine. Neu ist das Recht `schedule_nodes` (haben Admins) für die Online-Zeiten.
- Das Image der Datenbank wechselt auf TimescaleDB 2.32.3. Nach `docker compose pull && docker compose up -d` hebt der
  Health-Check von `postgres` die Erweiterung an und übergibt die Jobs von Superusern an `sermon_owner`; das dauert
  Sekunden, `migrate` und der Server warten darauf. Wer eine eigene Compose betreibt, übernimmt vorher das neue
  `postgres/health.sh` – sonst scheitern die eigenen Jobs von TimescaleDB nach dem Update.
- Die Migration 00088 ergänzt die Tabelle `nodes` um zwei Spalten (`online_windows`, `online_windows_set_at`); der
  Service `migrate` spielt sie wie gewohnt vor dem Start des Servers ein. Bestehende Nodes haben keine Online-Zeiten,
  für sie ändert sich nichts.
- Agents: Ein Server 1.2 arbeitet mit Agents 1.1.x; am Agent-Protokoll ändert sich nichts.
- Rollback: den vorigen Digest in `.env` (`use-release.sh` notiert ihn); der Server 1.1.1 läuft gegen die migrierte
  Datenbank. Deren Image bleibt dabei auf TimescaleDB 2.32.3, die angehobene Erweiterung lässt sich nicht zurückstufen;
  ganz zurück nur mit dem Backup von vor dem Upgrade.
