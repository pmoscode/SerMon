# 0048 – Nodes mit Online-Zeiten

- Status: accepted
- Datum: 2026-12-16
- Bezug: KONZEPT.md §2 (D35), §11, §14.2; ADR 0041 (Deaktivieren); IMPLEMENTIERUNGSPLAN V1.1-02

## Kontext

Manche Hosts laufen planmäßig nur zeitweise, etwa ein Backup-Server, der nachts ein paar Stunden läuft und sich nach
der Arbeit selbst herunterfährt. Heute meldet SerMon dafür jeden Morgen „Node offline“ (`system.node.offline`,
`absence` > 60 s) und bei jedem Start „Node neu gestartet“. Abhilfe gibt es nur über Umwege:

- die Standardregel per Selektor auf die übrigen Gruppen beschränken. Selektoren können nichts ausschließen, und jede
  neue Gruppe muss dort ergänzt werden;
- ein tägliches Wartungsfenster (höchstens 24 h). Der Alert läuft darin stumm weiter, und ein ausgefallener Start
  fällt nicht auf. Gerade den will der Betreiber aber sehen.

Randbedingungen: Die Auswertung der Regeln läuft zustandslos über `fleet.Node` (`LastSeenAt`) und muss einen
Neustart des Servers überstehen. Zeitfenster gibt es schon als `routing.Schedule` (Wochentage, Beginn, Dauer,
IANA-Zeitzone): bei den Wartungsfenstern und im Fenster der Update-Richtlinie.

## Optionen

1. **Am Node: Online-Zeiten als Zeitfenster je Wochentag.** Wer den Node kennt, trägt ein, wann er läuft. Neue Gruppen
   brauchen nichts; Flotte, Regeln und Updates sehen dieselbe Angabe.
2. **Am Node: nur eine Frist** („spätestens alle N Stunden“). Einfacher, sagt aber nicht, wann der Node fehlt: Ein
   Start, der um 01:00 hätte kommen sollen, fällt erst N Stunden später auf. Die Flotte kann „planmäßig aus“ nicht von
   „überfällig“ unterscheiden, solange die Frist läuft.
3. **Selektor mit Ausschluss** (`exclude_tags`) und eine eigene `absence`-Regel mit langer Frist. Das löst „neue
   Gruppen vergessen“ allgemein, aber die Flotte zeigt weiter „offline“, und der Neustart-Alarm bleibt.

## Entscheidung

Gewählt: **Option 1** (Product Owner, 2026-12-16).

- **Online-Zeiten** sind eine Liste von Fenstern im Format von `routing.Schedule` (Wochentage, Beginn, Dauer 15 min
  bis 24 h, IANA-Zeitzone), höchstens 14 je Node; so sind auch je Tag verschiedene Zeiten möglich. Eine leere Liste
  heißt: Der Node läuft immer, wie bisher. Gespeichert am Node (Spalten an `nodes`, mit dessen RLS) samt dem Zeitpunkt
  der letzten Änderung.
- **Bedeutung eines Fensters: Der Node kommt darin online.** Wann er wieder ausgeht, ist seine Sache, auch mitten im
  Fenster. Für einen Node mit Online-Zeiten gelten `system.node.offline` und `system.node.rebooted` deshalb nicht:
  Ausschalten und Starten sind dort der Normalfall.
- **Neue Standardregel `system.node.window_missed`** (kritisch, eigener Regeltyp `window`). Sie feuert **am Ende eines
  Fensters**, wenn der Node sich darin nicht gemeldet hat, und endet mit seiner nächsten Meldung. Ausgewertet wird
  zustandslos: Liegt `LastSeenAt` vor dem Beginn des zuletzt beendeten Fensters, hat der Node es verpasst. Ein Fenster
  zählt nur, wenn es nach der letzten Änderung der Online-Zeiten und nach dem Enrollment begonnen hat; ein Node, der sich
  nie gemeldet hat, ergibt nichts (wie bei `absence`). Ein Neustart des Servers verliert nichts, auch ein Fenster, das
  während eines Ausfalls des Servers endete, zählt. Wartungsfenster schalten die Regel stumm wie die beiden anderen.
- **Flotte und Node-Seite:** Ein Node mit Online-Zeiten, der offline ist und kein Fenster verpasst hat, steht als
  „planmäßig aus“ da, nicht als „offline“, und zählt im Kopf der Flotte nicht zu den Ausfällen. Mit verpasstem Fenster
  ist er „offline“. Die Online-Zeiten stehen auf der Node-Seite, mit dem nächsten Fenster.
- **Rechte:** neue Action `schedule_nodes` (Admin der Gruppe, wie `tag_nodes`), mit frischem Step-up, denn
  Online-Zeiten schalten Alarme ab; jede Änderung im Audit-Log.
- **Updates:** Der Rollout überspringt Nodes, die offline sind, wie bisher. Die Hilfe zu Online-Zeiten sagt, dass
  sich das Fenster der Update-Richtlinie mit den Online-Zeiten überschneiden muss. Ein Hinweis in der UI, wenn es das
  nie tut, bleibt eine Folgearbeit (er braucht die Richtlinie der Gruppe in der Ansicht des Nodes).

## Konsequenzen

- Positiv: Zeitweise laufende Hosts melden keinen Fehlalarm mehr und fallen trotzdem auf, wenn ein Start ausbleibt.
  Neue Gruppen brauchen nichts. Die Regel bleibt zustandslos.
- Negativ / Risiken: Ein Fenster wird erst an seinem Ende geprüft. Ein langes Fenster (z. B. 22:00–06:00) meldet einen
  ausgefallenen Start erst um 06:00; das ist so gewollt (weniger Fehlalarme bei spätem Start). Wer früher gewarnt werden
  will, wählt ein kürzeres Fenster. Ein Node, der im Fenster kurz kommt und gleich wieder abstürzt, gilt als gekommen:
  Ausfälle innerhalb des Fensters meldet SerMon bei diesen Nodes nicht.
- Security-Auswirkungen: Neue schreibende RPC mit Autorisierung (`schedule_nodes`, gruppenbezogen, Step-up) und
  Audit-Eintrag;
  Zeitzonen nur als IANA-Name nach der Prüfung von `routing.Schedule`. Ein Admin kann damit Offline-Alarme eines Nodes
  abschalten, wie heute schon über Regeln, Selektoren und Wartungsfenster; das Audit-Log zeigt es. Keine neuen Daten
  vom Agent, keine Änderung am Protokoll Agent ↔ Server.
- Folgearbeiten: Hinweis an einem Node, dessen Online-Zeiten sich nie mit dem Fenster der Update-Richtlinie
  überschneiden; Updates beim nächsten Start nachholen, wenn der Testbetrieb das verlangt (beides in
  `IMPROVEMENTS.md`).
