# Online-Zeiten

Manche Hosts laufen planmäßig nur zeitweise, etwa ein Backup-Server, der nachts ein paar Stunden arbeitet und sich danach selbst ausschaltet. Für sie trägst du auf der Node-Seite unter **Verwalten** Online-Zeiten ein: Fenster je Wochentag mit Beginn, Dauer und Zeitzone. Ohne Fenster läuft ein Node immer, wie bisher.

## Was ein Fenster bedeutet

Der Node **kommt in jedem Fenster online**. Wann er wieder ausgeht, ist seine Sache, auch mitten im Fenster. Deshalb gilt für einen Node mit Online-Zeiten:

- **Kein „Node offline“ und kein „Neustart erkannt“:** Ausschalten und Starten sind bei ihm der Normalfall.
- **„Online-Zeit verpasst“** (`system.node.window_missed`, kritisch) kommt **am Ende eines Fensters**, wenn er sich darin nicht gemeldet hat. Der Alert endet mit seiner nächsten Meldung. Ein langes Fenster meldet einen ausgefallenen Start also erst an seinem Ende; wer früher gewarnt werden will, wählt ein kürzeres Fenster.
- In der Flotte steht er als **„Planmäßig aus“** und zählt nicht zu den Ausfällen. Hat er ein Fenster verpasst, steht er als „Offline“ da.

Ein Fenster, das vor dem Speichern der Online-Zeiten begonnen hat, zählt noch nicht. Wartungsfenster schalten auch diesen Alert stumm.

## Mehrere Fenster

Bis zu 14 Fenster je Node, jedes 15 Minuten bis 24 Stunden lang, z. B. Montag bis Freitag ab 01:00 für 4 h und am Wochenende ab 22:00 für 3 h. Ein Fenster darf über Mitternacht gehen; die Zeiten gelten in der gewählten Zeitzone, auch über die Umstellung auf Sommer- und Winterzeit.

## Updates

Der Rollout der Updates überspringt Nodes, die offline sind. Liegt das Fenster der Update-Richtlinie außerhalb der Online-Zeiten, bekommt der Node keine automatischen Updates; leg die Fenster dann so, dass sie sich überschneiden.

Online-Zeiten setzen Admins der Gruppe des Nodes, mit einer frischen Bestätigung des Passworts; jede Änderung steht mit altem und neuem Stand im Audit-Log.
