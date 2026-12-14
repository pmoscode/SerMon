# Updates

Was der Node aktualisieren könnte, aus dem letzten Bericht seines Agents: Security-Updates zuerst, dazu ob ein Neustart
nötig ist. Operatoren der Gruppe können von Hand aktualisieren und neu starten.

## Woher die Liste kommt

Der Agent fragt alle 6 Stunden, nach jedem Lauf des Paketmanagers und auf Anforderung (**Neu auflisten**) den Root-Helper
nach den Updates (apt, dnf oder apk). Namen, Versionen und Quellen stammen aus den Paketquellen des Hosts und werden nur
als Text gezeigt. Alpine kennt keine Security-Updates: Dort gibt es nur „alle“.

## Jetzt aktualisieren

1. **Jetzt aktualisieren** zeigt die Pakete, die installiert würden – nur die Security-Updates oder alle.
2. Mit **Danach neu starten** startet der Node neu, wenn er es braucht und der Host es erlaubt.
3. Nach der Bestätigung (mit erneuter Anmeldung) läuft ein Rollout mit dem `maxParallel` der Gruppe. Reboot- und
   Offline-Alerts des Nodes sind währenddessen stumm.

Ein Lauf, den der Node noch nicht begonnen hat, lässt sich unter **Läufe** abbrechen; einen schon gesendeten zieht der
Agent zurück, solange er noch auf den Root-Helper wartet. Ein Node bekommt keinen zweiten Neustart, solange einer
läuft, und keinen Neustart oder Agent-Update von Hand, während er in einem Rollout ist. Je Organisation laufen
höchstens 100 Läufe gleichzeitig.

Was gerade unterwegs ist, zeigt das Band **In Arbeit**: ob ein Auftrag noch auf den Agent wartet, gesendet ist oder
läuft, ob der Agent nach **Neu auflisten** noch listet und ob der Host nach einem Neustart zurück ist. Die Seite fragt
dafür alle 5 Sekunden nach, auch wenn man sie verlassen hat und wiederkommt. Solange ein Lauf offen ist, sind
**Jetzt aktualisieren**, **Neu starten** und das Agent-Update gesperrt. Ist alles fertig, steht das Ergebnis unter
**Läufe**.

## Was der Host erlaubt

In `/etc/sermon/helper.toml` entscheidet der Host selbst: `allow_remote_updates` (ab Werk an) und `allow_remote_reboot`
(ab Werk aus). Der Server kann das nicht ändern; die Knöpfe sind dann gesperrt und sagen warum. Ohne Root-Helper gibt
es keine Updates aus der Ferne.

## Agent

Version, Installationsart und Kanal des Agents. Ist er per `install.sh` installiert und bietet der Kanal eine neuere
Version, aktualisiert **Agent aktualisieren** ihn (mit erneuter Anmeldung). Der Root-Helper prüft die Signatur, ersetzt
die Binary und legt die alte zurück, wenn die neue sich nicht binnen 2 Minuten verbindet. Der Host kann es mit
`allow_self_update = false` verbieten.
