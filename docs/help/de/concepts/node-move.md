# In eine andere Gruppe verschieben

Ein Node gehört zu genau einer Gruppe; sie bestimmt, wer ihn sieht, und was sein Agent als Konfiguration, Module und Zugangsdaten bekommt. Admins der alten und der neuen Gruppe verschieben ihn nach einer frischen Bestätigung, der Wechsel steht im Audit-Log.

## Was sich ändert

- **Wer ihn sieht:** ab sofort nur die Mitglieder der neuen Gruppe (und wer Rechte auf alle Gruppen hat) – mit seiner ganzen Historie: Metriken, Events, Alerts und Logs gehen mit. Mitglieder nur der alten Gruppe sehen ihn nicht mehr.
- **Sein Agent:** Die Version der Konfiguration steigt, der Agent bekommt sofort Log-Einstellungen, Module und Zugangsdaten der neuen Gruppe. Die Zugangsdaten der alten Gruppe ersetzt er ganz; er behält keine davon. Über eine andere Server-Instanz dauert das bis zu einer Minute.
- **Alerts:** Regeln, Benachrichtigungen und Wartungsfenster der neuen Gruppe gelten. Offene Alerts bleiben beim Node, wenn ihre Regel auch für die neue Gruppe gilt; eine Regel nur der alten Gruppe beendet sie in der nächsten Runde.
- **Silences** werden nicht geändert: Eine Silence der alten Gruppe – auch eine, die den Node nennt – schaltet ihn nicht mehr stumm, eine der neuen Gruppe sofort.
- **Updates:** Ein Rollout der alten Gruppe lässt ihn aus (sein Platz steht im Verlauf als übersprungen). Die Update-Policy der neuen Gruppe gilt ab ihrem nächsten Fenster; ein Rollout, der dort schon läuft, nimmt ihn nicht mehr auf.
- **Vorschläge für Module:** Es gelten die ausgeblendeten Vorschläge der neuen Gruppe.

Tags, Identität und Zertifikate bleiben, wie sie sind.

## Wann es nicht geht

Steckt der Node gerade in einem Schritt eines Rollouts (Update, Neustart, Health-Check, Update des Agents), wartet man, bis der Schritt endet, oder bricht den Rollout ab. Ein Node, der gelöscht wird, lässt sich nicht verschieben; erst das Löschen abbrechen ([Deaktivieren und löschen](help:concepts/node-lifecycle)).
