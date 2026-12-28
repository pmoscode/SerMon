# Änderungen für die nächste Version

Hier steht in Sätzen für Betreiber, was seit dem letzten Release (`v1.2.0`) neu ist. Das `CHANGELOG.md` erzeugt
release-please aus den Commits; diese Datei ergänzt es um das Warum und ist die Vorlage für den Text des Release-PRs
und seinen Abschnitt `### Upgrade` (`docs/release.md`). Wer eine Aufgabe abschließt, trägt sie hier im selben PR ein.
Stammt sie aus `IMPROVEMENTS.md`, verschwindet sie dort. Nach dem Release wird die Datei geleert, nur die
Überschriften bleiben.

## Neu

## Verbessert

## Behoben

- **Erfolgreiche Updates nicht mehr als gescheitert gemeldet** (V1.1-18): Endete ein Update genau in dem Moment, in dem
  der Agent danach fragte, meldete der Root-Helper „ended without a result“ mit Exit-Code -1, obwohl alles installiert
  war. Am ehesten traf es Updates über apt, dnf oder apk, die den Agent selbst mit aktualisieren. Der Fix steckt im
  Helper und wirkt, sobald er auf dem Host aktualisiert ist.

## Upgrade
