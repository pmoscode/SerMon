# 0046 – Die TimescaleDB-Erweiterung im Health-Check aktualisieren

- Status: accepted
- Datum: 2026-12-04
- Bezug: KONZEPT.md §22, D13, D23; ADR 0007, ADR 0028; IMPLEMENTIERUNGSPLAN V1-18, V1-34, V1-35, V1.1-01; Threat Model T138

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

## Nachtrag V1.1-01 (2026-12-16): Jobs von Superusern an den Eigentümer übergeben

Ab TimescaleDB 2.32.2 startet der Scheduler keinen Job mehr, der einem Superuser gehört, wenn die Datenbank einer
normalen Rolle gehört (timescale/timescaledb#11213) – so die Datenbank von SerMon (`sermon_owner`, ADR 0007). Die
eigenen Jobs der Erweiterung („Job History Log Retention Policy“, „Telemetry Reporter“) legt das Image als `postgres`
an; sie scheiterten danach dauerhaft („permission denied to run background job as superuser“). Die Jobs von SerMon
gehören `sermon_owner` und waren nicht betroffen. Bis hierher blieb das Image auf 2.32.1 (Renovate nur mit Freigabe).

Der Health-Check übergibt jetzt nach dem Update, in einer eigenen Sitzung, in jeder Datenbank mit TimescaleDB, die
keinem Superuser gehört, alle Jobs von Superusern an den Eigentümer der Datenbank (`_timescaledb_config.bgw_job.owner`)
und gibt ihm `SELECT, DELETE` auf `_timescaledb_internal.bgw_job_stat_history`, die der Retention-Job des
Job-Verlaufs braucht. Beides ist wiederholbar und schreibt nichts, wenn alles stimmt; jede Änderung steht im Ergebnis
des Health-Checks, danach laufen die gescheiterten Jobs der Datenbank sofort erneut. Scheitert die Übergabe, bleibt
`postgres` „unhealthy“. Datenbanken des Superusers (`postgres`, `template1`) bleiben unverändert, dort laufen seine
Jobs weiter. Die Compose hebt das Image auf 2.32.3; die Regel in `renovate.json` entfällt.

- Security: Die Jobs laufen mit weniger Rechten als zuvor (Eigentümer statt Superuser). `sermon_owner` darf den
  Job-Verlauf lesen und kürzen; er enthält nur Läufe und Fehler der Jobs seiner Datenbank. Der Name des Eigentümers
  kommt aus dem Katalog und wird mit `format(%I)` gequotet; das Skript bleibt bei festen SQL-Befehlen.
- Test: `extension_update_integration_test.go` spielt es mit den echten Images nach (2.32.1 → 2.32.3, Datenbank wie in
  der Compose im Besitz einer normalen Rolle): ohne die Übergabe scheitert der eigene Job der Erweiterung.

## Nachtrag V1.1-09 (2026-12-19): Der Scheduler lädt die übergebenen Jobs neu

Im Testbetrieb (V1-18) scheiterte nach der Übergabe die „Job History Log Retention Policy“ weiter als `postgres`,
obwohl sie im Katalog schon `sermon_owner` gehörte, bis zu einem `alter_job` von Hand. Der Scheduler hält die Jobs, die
er geladen hat, samt Eigentümer im Speicher; das `UPDATE` auf `_timescaledb_config.bgw_job` erfährt er nicht. Er
startet mit dem Container, also vor dem Health-Check, und hält den alten Eigentümer bis zum nächsten Neustart oder bis
etwas den Job anfasst. Sofort erneut liefen nur gescheiterte Jobs; der Retention-Job war zuletzt erfolgreich gelaufen
und wurde erst bei seinem nächsten Lauf (alle 6 h) als `postgres` gestartet.

Der Health-Check ruft jetzt in derselben Transaktion `alter_job(id)` ohne Änderungen für jeden übergebenen Job auf:
Der Zeitplan bleibt, der Scheduler lädt die Jobs beim Commit neu. Ein Neustart der Background-Worker
(`restart_background_workers`) wäre gröber und müsste nach dem Commit in einer eigenen Sitzung laufen. Wer schon
übergeben hat, braucht nichts: Nach dem nächsten Neustart von `postgres` lädt der Scheduler die Jobs ohnehin aus dem
Katalog; vorher hilft ein `alter_job` auf die Jobs (Troubleshooting).

- Test: `extension_update_integration_test.go` plant den eigenen Job der Erweiterung vor dem Health-Check kurz danach
  ein und fasst ihn danach nicht mehr an; vorher rot („permission denied to run background job as superuser“),
  `scripts/postgres-health_test.sh` verlangt den Aufruf.
