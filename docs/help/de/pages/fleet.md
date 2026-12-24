# Flotte

Die Übersicht aller Server, die du in deinen Node-Gruppen sehen darfst – mit Status und den wichtigsten Kennzahlen auf einen Blick.

## So liest du die Seite

- Von oben nach unten: das **Lagebild** in einem Satz mit den Zählern je Status (ein Klick filtert) und dem, was sonst offen ist (Alerts, Security-Updates, Neustarts); dann **Alle Nodes**: zuerst die, für die gilt **Braucht Aufmerksamkeit**, die schlimmsten vorn, danach die übrigen nach Gruppen, jede Gruppe einklappbar. Jeder Node steht genau einmal da; „2 von 3“ an einer Gruppe heißt, dass einer ihrer Nodes weiter oben steht. Mit einem Filter und in der Tabelle stehen alle Treffer in einer Liste.
- Warum ein Node auffällt, steht auf seiner Kachel: die Namen seiner offenen Alerts, ein gelber oder roter Balken über der Schwelle oder „Zuletzt gesehen“. Haben viele Nodes denselben offenen Alert, nennt ihn das Lagebild einmal; der Klick führt zu diesen Alerts.
- Der Status kommt aus den Kennzahlen (Warnung ab 80 %, kritisch ab 90 %) und wird von offenen Alerts des Nodes angehoben: ein kritischer Alert macht ihn kritisch. Quittierte und stummgeschaltete Alerts zählen nicht.
- **Online** heißt: Der Agent hat sich in den letzten 60 Sekunden gemeldet. Ein Server ohne Kontakt erscheint als **offline**, auch wenn er nur das Netz verloren hat.
- Die Kennzahlen zeigen den letzten Wert der vergangenen Minute: [CPU-Auslastung](help:figures/cpu_busy), [Arbeitsspeicher](help:figures/memory_used) und [vollstes Dateisystem](help:figures/filesystem_max_used), [Uptime](help:figures/uptime) und der CPU-Verlauf der letzten 15 Minuten auf den Kacheln; [Load pro CPU](help:figures/load_per_cpu) und [Netzwerk](help:figures/network) zusätzlich in der Tabelle.
- Fehlt eine Kennzahl, hat der Agent sie noch nicht geliefert, etwa kurz nach dem Start.
- [Tags](help:concepts/tags) wie `env=prod` stehen unter dem Namen; der Filter **Tag** zeigt nur Server mit diesem Paar, die Suche findet Tags ebenfalls.

## Typische nächste Schritte

1. Offline-Server prüfen: Läuft der Dienst `sermon-agent`, ist der Server erreichbar?
2. Auffällige Werte anklicken und im Node-Detail den Verlauf ansehen. Wie die Charts funktionieren, steht unter [Charts und Zeitraum](help:concepts/charts).
3. Neue Server über „Node hinzufügen“ einbinden.
