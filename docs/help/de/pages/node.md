# Node

Alles zu einem Server, vom Überblick zu den Details: Kopfzeile mit Status und Kennzahlen, der Reiter Übersicht mit dem Befund und vier Charts, dahinter die Bereiche im Einzelnen.

## So liest du die Seite

- **Übersicht** nennt, was auffällt – Kennzahlen über der Schwelle, offene Alerts, eine Sperre – jeweils mit dem Weg zum passenden Reiter, und zeigt CPU, Speicher, Netzwerk und Datenträger. Ohne Befund steht dort „Keine Auffälligkeiten“.
- Die Reiter sind gruppiert: Ressourcen (CPU, Speicher, Datenträger, Netzwerk), Aktivität (Prozesse, Logs, Security), Pflege (Updates, Module) und Verwalten. **Systemdetails** im Kopf klappt Kernel, CPUs, Arbeitsspeicher, Uptime, Agent-Version und Aufnahme auf.

- Alle Charts zeigen denselben Zeitraum und folgen gemeinsam dem Mauszeiger. Ziehen zoomt, Doppelklick setzt zurück – mehr unter [Charts und Zeitraum](help:concepts/charts).
- Jeder Chart hat ein ⓘ mit Erklärung der Metrik.
- Die Tabelle der Dateisysteme zeigt, wann ein Dateisystem bei gleichem Trend voll ist (lineare Regression über 24 Stunden). „Nicht absehbar“ heißt: kein Wachstum oder erst in über einem Jahr.
- Im Bereich Netzwerk lassen sich die Raten in bit/s statt Byte/s anzeigen.
- Ein Hinweis unter dem Namen erscheint, wenn der Node keine Security-Events liefern kann oder sie nur unverifiziert aus einer Logdatei kommen – mehr unter [Quelle der Security-Events](help:concepts/security-source).
- Der Reiter **Prozesse (Live)** zeigt die Prozesse wie in `top`, alle 2 Sekunden neu – sortierbar, mit Filtern, als Baum und mit Details pro Prozess. Er läuft nur, solange er offen ist; mehr unter [Live-Ansicht der Prozesse](help:concepts/live-view).
- Der Reiter **Security** zeigt die Security-Events des Nodes mit Summen, Chart, Top-IPs und Top-Usern; „Im Security-Dashboard öffnen“ führt mit demselben Filter zur Seite [Security](/security) – mehr unter [Security](help:pages/security_events).
- Der Reiter **Verwalten** sammelt, was sich selten ändert: [Tags](help:concepts/tags), [Online-Zeiten](help:concepts/online-windows), Gruppe, Identität sowie [Deaktivieren und Löschen](help:concepts/node-lifecycle). Er zeigt, ob der Node gesperrt ist, seine letzte Adresse und ein offenes Übernahmefenster; Operatoren rotieren, widerrufen und entsperren dort den Schlüssel oder erlauben die Übernahme nach einer Neuinstallation – mehr unter [Identität des Nodes](help:concepts/node-identity). Admins verschieben den Node dort auch in eine andere Gruppe ([In eine andere Gruppe verschieben](help:concepts/node-move)).

## Module

Der Reiter **Module** zeigt die Module, die die Gruppe des Nodes betreibt, wie es ihnen geht und ihre Metriken, dazu Vorschläge des Agents wie „nginx erkannt – Modul aktivieren?“ (Admins können sie für die Gruppe ausblenden). Mehr dazu: [Module](help:concepts/modules).

## Anomalien

Das rote Band in den Charts markiert Minuten, in denen eine Metrik zugleich von ihrer üblichen Stunde der Woche und vom
Verlauf der letzten Stunden abwich; neben dem Titel steht dann „ungewöhnlich“. **Was war ungewöhnlich?** prüft den
gewählten Zeitraum und nennt die Metriken mit dem höchsten Score. In den ersten 7 Tagen steht „lernt noch“ oben auf der
Seite ([Anomalien](help:concepts/anomalies)).

## Typische nächste Schritte

1. Auffällige Kennzahl im Chart eingrenzen: Zeitraum wählen, in den Ausschlag hineinzoomen.
2. Über die Hilfe der Metrik typische Ursachen nachlesen.
3. Ein Dateisystem mit naher Prognose aufräumen oder vergrößern, bevor es voll ist.
