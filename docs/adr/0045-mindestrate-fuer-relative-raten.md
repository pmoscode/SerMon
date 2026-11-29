# 0045 – Mindestrate für relative Raten-Regeln

- Status: accepted
- Datum: 2026-11-29
- Bezug: KONZEPT.md §12.2, §12.3, D22; ADR 0019; IMPLEMENTIERUNGSPLAN V1-30

## Kontext

Die Standardregeln für Fehler und Drops an Interfaces vergleichen den Anteil an den Paketen (`rate` mit `relativeTo`,
Warnung ab 0,1 %, kritisch ab 1 %). Im Testbetrieb (V1-18) feuerte „Empfangs-Drops am Interface“ regelmäßig auf zwei
Hosts eines Homelabs. Gemessen auf beiden: 20 neue Drops pro Minute bei 40 bzw. 78 Paketen pro Sekunde (0,84 % und
0,43 %), keine Verluste der Karte (`missed` 0) und keine der CPU (`softnet_stat` 0). Die Drops waren Rundsende-Frames
mit dem Ethertype `0x8899` eines Zyxel-Switches (Schleifenerkennung), alle 3 s: Linux kennt kein Protokoll dafür und
zählt sie als `rx_dropped`. Dasselbe gilt für LLDP, nicht eingerichtete VLANs oder abgeschaltetes IPv6.

Solche Frames sind eine feste Zahl pro Zeit, unabhängig vom Verkehr. Ein reiner Anteil meldet sie auf jedem
Interface mit weniger als einigen hundert Paketen pro Sekunde, also auf fast jedem Host im Leerlauf, und gerade dann,
wenn wenig los ist. Echte Verluste (volle Puffer, überlastete CPU) treten dagegen unter Last auf, mit Hunderten oder
Tausenden Drops pro Sekunde.

Randbedingungen: keine freien Ausdrücke in Regeln (KONZEPT §12), ein Regelformat für Standardregeln und Overrides,
Abwärtskompatibilität des Schemas.

## Optionen

1. **Schwellen anheben** (z. B. 1 % / 5 %).
   - Pro: keine Änderung am Format.
   - Contra: verschiebt nur die Grenze: Bei 10 Paketen pro Sekunde sind 0,33 Drops pro Sekunde 3,3 %; echte Verluste
     auf einem viel genutzten Interface würden später gemeldet.
2. **Fremde Frames ausblenden**, z. B. ein eigener Zähler des Agents ohne die Drops für unbekannte Protokolle.
   - Pro: misst, was gemeint ist.
   - Contra: `/proc/net/dev` und `/sys/class/net/*/statistics` trennen sie nicht (`rx_dropped` enthält die Drops des
     Kerns und `rx_missed_errors`); `rx_otherhost_dropped` und Ähnliches gibt es nicht auf allen Kerneln der
     Zielsysteme.
3. **Mindestrate** `minRate`: die mittlere Rate der Metrik selbst (pro Sekunde über das Fenster), unter der eine
   relative Raten-Regel ruhig bleibt und einen feuernden Alert beendet.
   - Pro: ein kleines, typisiertes Feld; trennt „wenige Frames auf einem ruhigen Interface“ von „viele Verluste“;
     wirkt auch für Overrides der Orgs.
   - Contra: eine zweite Grenze, die man kennen muss; an der Mindestrate selbst kann ein Alert öfter wechseln.

## Entscheidung

Gewählt: Option 3. `AlertRuleSpec.min_rate` (YAML `minRate`, ≥ 0, endlich; 0 heißt keine) gilt nur für `rate` mit
`relativeTo`; sonst lehnt der Loader die Regel ab. Liegt die mittlere Rate der Metrik einer Instanz unter `minRate`,
ist die Beobachtung ruhig und erfüllt `clear`; ihr Wert bleibt der Anteil, damit die UI weiter zeigt, was gemessen
wurde. Die Rate an der Grenze zählt (`≥ minRate` wird verglichen).

Standardwerte:

- **Drops** (Empfang und Senden): `minRate: 1`, also im Mittel mindestens ein verworfenes Paket pro Sekunde (600 in
  10 min). Das ist das Dreifache der gemessenen Schleifenerkennung und weit unter echten Pufferüberläufen.
- **Fehler** (Empfang und Senden): `minRate: 0.01`, mindestens sechs in 10 min. Fehler kommen nicht von fremden
  Frames; die Grenze hält nur einzelne Fehler eines fast leeren Interfaces zurück.

## Konsequenzen

- Positiv: Die Drop-Regeln melden auf ruhigen Interfaces keine harmlosen Frames mehr; echte Verluste unter Last
  bleiben bei denselben Anteilen gemeldet. Die Hilfetexte erklären die Grenze und die harmlosen Drops.
- Negativ / Risiken: Echte, aber seltene Verluste unter 1 pro Sekunde meldet die Drop-Regel nicht mehr. Wer sie sehen
  will, setzt `minRate` im Override der Org kleiner oder auf 0. Wechsel an der Grenze fängt die Erkennung von
  Flapping ab.
- Security-Auswirkungen: keine; ein neues, begrenztes Zahlenfeld im Schema (protovalidate), keine neue Abfrage.
- Folgearbeiten: Optional meldet der Agent `rx_missed_errors` getrennt, damit Verluste der Karte von fremden Frames
  unterscheidbar werden.
