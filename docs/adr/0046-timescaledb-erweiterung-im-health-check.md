# 0046 – Die TimescaleDB-Erweiterung im Health-Check aktualisieren

- Status: accepted
- Datum: 2026-12-04
- Bezug: KONZEPT.md §22, D13, D23; ADR 0007, ADR 0028; IMPLEMENTIERUNGSPLAN V1-18, V1-34, V1-35; Threat Model T138

## Kontext

Ein neueres Image von `timescale/timescaledb` bringt eine neuere Bibliothek der Erweiterung mit, aktualisiert sie in
den Datenbanken aber nicht: Jede Datenbank lädt weiter die Version ihrer Erweiterung (`extversion`), bis jemand
`ALTER EXTENSION timescaledb UPDATE` ausführt – als erstes Kommando einer eigenen Sitzung und als Eigentümer der
Erweiterung, also als Superuser. Die Anleitung der Compose sagte dazu nichts.

Im Testbetrieb (V1-18) hat Renovate das Image von 2.32.0 (PostgreSQL 17.11) auf 2.32.1 (17.12) gehoben. Ab dem
Neustart mit rc.3 scheiterten **alle** Jobs von TimescaleDB: PostgreSQL 17.12 prüft beim Freigeben eines Portals
dessen Zustand, und der Job-Runner von 2.32.0 verletzt das (`cannot drop portal "" while it is being set up`,
timescale/timescaledb#11038, behoben in 2.32.1). Die Aggregate liefen nur noch alle paar Minuten, Kompression und
Retention kaum noch; SerMon merkte nichts davon (V1-35). Die Arbeit der Jobs wurde trotzdem festgeschrieben, verloren
ging nichts.

Dasselbe trifft jeden Betreiber, der das Image der Datenbank aktualisiert – mit dem nächsten Release von SerMon oder
von Hand – und `docker compose pull && up -d` ausführt.

Randbedingungen: Der Superuser bleibt im Container der Datenbank (ADR 0007, M2-36); `migrate` arbeitet als
`sermon_owner`, der Server als `sermon_app`. Jeder Container ist schreibgeschützt, ohne Capabilities, ohne neue
Privilegien (ADR 0028, `check-compose.sh --hardened`). Die Compose soll keine neuere Version von Docker Compose
voraussetzen.

## Optionen

1. **Nur dokumentieren:** ein Schritt von Hand nach jedem neuen Image. Einfach, aber genau der Schritt, der im
   Testbetrieb fehlte; vergisst ihn ein Betreiber, scheitern die Jobs unbemerkt.
2. **`migrate` aktualisiert die Erweiterung:** `sermon_owner` ist nicht Eigentümer der Erweiterung (sie legt das Image
   beim ersten Start als Superuser an) und kann sie nicht aktualisieren. Dafür bräuchte `migrate` die Rolle oder das
   Passwort des Superusers – der verließe den Container der Datenbank.
3. **Ein eigener einmaliger Service mit dem Superuser** vor `migrate`: dasselbe Problem, das Passwort des Superusers in
   einem weiteren Container.
4. **Ein Hook nach dem Start des Containers** (`post_start`): braucht Docker Compose ab 2.30 und wartet nicht von
   selbst, bis PostgreSQL bereit ist; `migrate` könnte vorher starten.
5. **Der Health-Check des Containers der Datenbank:** Er läuft im Container selbst, verbindet sich als Superuser über
   den lokalen Socket (ohne Passwort, wie die Verwaltung von Hand) und meldet „healthy“ erst, wenn jede Datenbank die
   Version des Images hat. `migrate` und der Server warten schon heute auf „healthy“.

## Entscheidung

Gewählt: **Option 5.** Das Skript `deploy/compose/postgres/health.sh` (im Container `/usr/local/bin/sermon-health`):

- prüft wie bisher über TCP, ob PostgreSQL bereit ist (während der ersten Initialisierung antwortet ein temporärer
  Server nur am Socket);
- sucht in jeder Datenbank mit Verbindungen (`datallowconn`, also auch `postgres` und `template1`, in denen das Image
  die Erweiterung ebenfalls anlegt) eine ältere Version als die des Images (`pg_available_extensions.default_version`);
- führt dort `ALTER EXTENSION timescaledb UPDATE` aus, jeweils in einer eigenen Sitzung mit `psql -X`, und prüft
  danach erneut;
- setzt danach die Jobs der Datenbank, die gescheitert sind, auf sofort (`alter_job(…, next_start => now())`): Der
  Scheduler startet mit PostgreSQL, also vor dem Health-Check, und jeder fällige Job lief einmal mit der alten
  Bibliothek – sonst stünden etwa die Retention-Jobs bis zu einem Tag auf „Failed“;
- ist nur „healthy“, wenn alles aktuell ist. Scheitert das Update, bleibt der Container „unhealthy“, und weder
  `migrate` noch der Server starten auf Jobs, die scheitern (fail closed); die Meldung steht in
  `docker inspect` unter `State.Health`.

Der Superuser ist der des Images (`POSTGRES_USER`). Der Timeout des Health-Checks steigt von 3 auf 60 s, weil ein
Update Sekunden dauern kann. `check-compose.sh --hardened` verlangt den Health-Check samt Skript bei jedem Service mit
dem Image von TimescaleDB. Die Compose hebt das Image auf 2.32.1.

## Konsequenzen

- Positiv: `pull && up -d` reicht wieder, auch nach einem neuen Image der Datenbank; kein Secret verlässt den
  Container der Datenbank; keine neue Version von Docker Compose nötig. Der Test (Testcontainers) spielt den Fall aus
  dem Testbetrieb nach: Installation auf 2.32.0, neues Image, Jobs scheitern, Health-Check, Jobs laufen wieder.
- Negativ / Risiken: Ein Health-Check, der etwas ändert, ist ungewöhnlich; das Skript tut nur dann etwas, wenn eine
  Version abweicht, sonst ist es ein lesender Check. Sitzungen, die vor dem Update die alte Bibliothek geladen
  haben, lehnt TimescaleDB danach ab – der Server verbindet sich erst nach „healthy“. Ein älteres Image als die
  Erweiterung (Downgrade) kann nicht aktualisieren und bleibt „unhealthy“; zurück geht es nur über den Restore
  (Rollback-Hinweise der Releases).
- Security-Auswirkungen: Der Superuser handelt weiterhin nur im Container der Datenbank, über den lokalen Socket
  (Authentifizierung `trust` nur dort, wie bisher für die Verwaltung). Das Skript führt feste SQL-Befehle aus, ohne
  Eingaben von außen.
- Folgearbeiten: Das Self-Monitoring meldet gescheiterte Jobs und eine ausstehende Erweiterung (V1-35). Wer eine
  eigene Compose betreibt (etwa hinter einem anderen Reverse-Proxy), übernimmt Skript und Health-Check
  (Anleitung zum Upgrade).
