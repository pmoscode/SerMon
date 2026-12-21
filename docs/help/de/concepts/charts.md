# Charts und Zeitraum

Alle Charts einer Seite zeigen denselben Zeitraum und folgen gemeinsam dem Mauszeiger.

## Bedienen

- **Zeitraum wählen:** über die Schaltflächen (15 Minuten bis 30 Tage). Der Zeitraum endet immer jetzt und läuft mit.
- **Hineinzoomen:** mit gedrückter Maustaste einen Bereich in einem Chart markieren. Alle Charts der Seite zoomen mit.
- **Zurück:** Doppelklick in einen Chart oder „Zoom zurücksetzen“.
- **Werte ablesen:** Unter dem Mauszeiger zeigt ein Kästchen Zeit und Werte aller Linien, der größte zuerst; die Linie am Mauszeiger wird hervorgehoben. Genauso zeigen das Log-Histogramm und die fehlgeschlagenen Logins den Zeitraum des Balkens mit den Zahlen je Schweregrad bzw. Node, die kleinen Verläufe in Flotte, Kapazität und Dashboards Zeitpunkt und Wert, die Heatmap Node, Zeitraum und Wert der Zelle.
- **Legende:** Ein Klick auf einen Eintrag blendet die Linie aus oder wieder ein, die Achse passt sich an. Steht der Mauszeiger über einem Eintrag, wird seine Linie hervorgehoben. Ab der sechsten Linie wiederholen sich die Farben gestrichelt.
- **Laden:** Beim ersten Laden steht „Wird geladen …“ über dem Chart. Lädt ein Chart neu, etwa nach dem Wechsel des Zeitraums, bleiben die alten Werte stehen, und ein schmaler Balken oben im Chart zeigt, dass neue kommen.

## Auflösung

Für die letzten 15 Minuten gibt es Werte im Sekundentakt, danach 10-Sekunden-, Minuten- und Stundenwerte. Bei langen Zeiträumen zeigt ein Punkt den Mittelwert eines Abschnitts; kurze Spitzen fallen dabei flacher aus.

## Lücken

Eine Lücke in der Linie heißt: Für diese Zeit liegen keine Werte vor, etwa weil der Server aus war oder der Agent keine Verbindung hatte. Gepufferte Werte trägt der Agent nach, sobald er wieder verbunden ist.
