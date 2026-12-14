# 0039 – Modul-Framework: Laufzeit, Konfiguration, Veto und Zugangsdaten

- Status: accepted
- Datum: 2026-11-26
- Bezug: KONZEPT.md §15, D18, §4.1 (Budget), §18; ADR 0030 (Konfiguration vom Server), ADR 0026 (Zustand der
  Collectors), ADR 0035 (Helper); Threat Model TB7 (neu), T47; IMPLEMENTIERUNGSPLAN M5-01 bis M5-07

## Kontext

KONZEPT §15 legt fest: Module sind in den Agent kompiliert, ab Werk aus, werden zentral je Node-Gruppe aktiviert und
über ein Formular aus einem JSON-Schema konfiguriert; der Agent schlägt Module vor, aktiviert aber nichts; Panics und
Hänger bleiben im Modul; Zugangsdaten (etwa ein DB-Passwort) gehen „Ende-zu-Ende verschlüsselt“ an den Agent und liegen
dort nur im Speicher.

Offen war, wie das zusammenpasst mit dem, was der Agent heute vom Server annimmt (ADR 0030: eng, typisiert, lokales
Veto gewinnt). Module verschieben die Grenze: Erstmals verbindet sich der Agent auf Wunsch des Servers mit anderen
Diensten. Ein kompromittierter Server könnte jeden Agent zur Sonde im Netz seines Hosts machen – interne Dienste
abfragen, Ports abtasten, Metadaten-Dienste der Cloud lesen (T47). Das ist die neue Vertrauensgrenze **TB7: Agent ↔
Dienste des Hosts**.

Kräfte: Security (die lokale Seite muss gewinnen), Budget (< 1 % eines Kerns und < 30 MiB mit Modulen), Einfachheit
(ein Vertrag für zehn Module), Bedienbarkeit (das Formular kommt aus dem Schema, nicht aus Handarbeit pro Modul).

## Optionen

### Laufzeit

1. **Ein Task je Modul im async-Thread des Agents** mit `tokio::time::timeout` je Lauf und `JoinHandle` gegen Panics
   (der Release-Build hat `panic = "unwind"`). Blockierendes (Dateien) über `spawn_blocking`.
2. **Ein Prozess je Modul** – echte Isolation auch gegen Speicher und Endlosschleifen, aber ein Prozess kostet je
   1–3 MiB RSS und Startzeit; bei zehn Modulen sprengt das das Budget.

### Konfiguration

1. **In `AgentConfig` von ADR 0030**, je Modul an/aus und eine JSON-Konfiguration, die das Schema des Agents prüft.
2. **Eigene typisierte Proto-Nachricht je Modul** – jeder neue Parameter wäre eine Proto-Änderung in drei Sprachen, das
   Formular dennoch Handarbeit.

### Zugangsdaten

1. **Im Server versiegelt (`secrets.Box`), über den mTLS-Stream in einer eigenen Nachricht, beim Agent nur im
   Speicher.** Der Agent-Port ist direkt veröffentlicht (TB1b): Die TLS-Verbindung endet in Server und Agent, kein Proxy
   dazwischen – das ist Ende-zu-Ende zwischen Server und Agent.
2. **Zusätzlich HPKE an einen Schlüssel des Agents.** Schützt nur gegen ein Mitschneiden des Streams *im* Server
   (der Server hält den Klartext zum Versiegeln ohnehin). `ring` bietet X25519 nur für einen einzigen Schlüsselaustausch
   je Schlüssel; es bräuchte eine neue Krypto-Abhängigkeit.
3. **Im Browser an die Nodes verschlüsselt, der Server sieht nie Klartext.** Echte E2E gegen den Server ist so nicht
   erreichbar: Der Server liefert das JavaScript der UI aus, ein kompromittierter Server liefert eben anderes.
   Zudem bräuchte jeder neue Node der Gruppe eine erneute Eingabe.

## Entscheidung

### Vertrag

Trait `Module` in `sermon-modules` (Skill `sermon-add-module`): `id`, `schema` (JSON, eingebettet), `validate`,
`discover`, `collect`. Jedes Modul hinter einem Cargo-Feature, alle im Release-Build. Metriken heißen
`sermon_<modul>_<name>_<einheit>`; jedes Modul legt die Labels und ihre Höchstzahl fest (wie die Collectors).

### Laufzeit (Option 1)

- Ein Task je aktivem Modul; Intervall je Modul aus der Konfiguration, **mindestens 10 s**, Standard 30 s.
- Je Lauf ein **Zeitbudget** (Standard 5 s, höchstens 30 s) mit Abbruch; ein Lauf, der in `spawn_blocking` hängt, lässt
  sich nicht abbrechen – das Modul gilt dann als hängend und startet keinen weiteren Lauf, bis der Thread zurückkommt
  (kein Stau von Threads).
- **Größe:** höchstens 256 Samples je Lauf, jede Antwort eines Dienstes höchstens 1 MiB; mehr ist ein Fehler des Laufs.
- Ein **Panic** endet im `JoinHandle`: Das Modul wird als abgestürzt gemeldet und nach einer Pause neu gestartet (30 s,
  verdoppelt bis 30 min). Weder der Agent noch andere Module merken etwas.
- **Gesundheit** je Modul als eigener Batch-Inhalt `ModuleHealth`: `ok`, `error`, `timeout`, `hung`, `crashed`,
  `invalid_config`, `vetoed`, mit Grund (höchstens 256 Byte, durch die Redaction der Org, ohne Zugangsdaten) und dem
  letzten Erfolg. Gesendet bei Änderung und alle 10 min.
- Kein Modul startet Programme (`sh`, `curl`, `psql` …). Ausnahme nur über eine feste Helper-Operation mit eigenem
  ADR-Nachtrag (SMART, M5-18).

### Konfiguration (Option 1)

- `AgentConfig` bekommt `repeated ModuleConfig modules` (höchstens 32): `id`, `enabled`, `interval`, `config_json`
  (höchstens 16 KiB, ohne Geheimnisse). Je Node gilt die Konfiguration seiner Gruppe.
- **Version:** derselbe Zähler der Org wie ADR 0030; jede Änderung an Modulen erhöht ihn in derselben Transaktion,
  ebenso das Verschieben eines Nodes in eine andere Gruppe (Nachtrag V1-26).
- **Prüfung je Modul, nicht je Konfiguration:** Ist ein Modul ungültig (Schema, Ziel außerhalb des Vetos), läuft nur
  dieses nicht (`invalid_config` mit Grund); Logs und andere Module übernimmt der Agent trotzdem. Sonst blockierte ein
  Tippfehler im nginx-Port die Log-Einstellungen der Gruppe.
- **Schema:** liegt beim Agent (`agent/crates/sermon-modules/schemas/<id>.json`); `just gen` kopiert es in den Server,
  wie die Standardregeln. Server und UI prüfen vor, maßgeblich ist der Agent. Erlaubt ist eine Teilmenge von JSON Schema
  2020-12 – ein Test prüft jedes Schema dagegen:
  - Wurzel `type: object` mit `properties`, `required`, `additionalProperties: false` (Pflicht)
  - Werte `string` (Pflicht `maxLength`; optional `minLength`, `pattern`, `enum`, `format` aus `uri`, `host-port`,
    `path`, `duration`), `integer` und `number` (Pflicht `minimum` und `maximum`), `boolean`, `array` von `string`
    oder `integer` (Pflicht `maxItems`)
  - `title`, `description`, `default`; `writeOnly: true` markiert ein Geheimnis
  - Beschriftungen der UI kommen aus den i18n-Texten (`module_<id>_<feld>`), `title` ist der Rückfall.

### Lokales Veto

`agent.toml` bekommt im Abschnitt `[local]` (wie `allow_logs`):

| Schlüssel | ab Werk | Bedeutung |
|---|---|---|
| `allow_modules` | `true` | `false`: kein Modul läuft, gemeldet als `vetoed` |
| `module_targets` | `["127.0.0.0/8", "::1/128"]` | Netze, mit denen sich Module verbinden dürfen |
| `module_hosts` | `["localhost"]` | Namen, die Module auflösen dürfen (`*.name`, `*` für alle; M5-33) |
| `module_ports` | `[80, 443, 465, 636, 993, 995, 3306, 5432, 6379, 8080, 8443, "9090-9999"]` | TCP-Ports, mit denen sich Module verbinden dürfen (`"1-65535"` für alle; M5-33) |
| `module_sockets` | `["/run", "/var/run"]` | Präfixe erlaubter Unix-Sockets |
| `module_file_prefixes` | `["/etc/ssl", "/etc/pki", "/etc/letsencrypt"]` | Präfixe lesbarer Dateien (Zertifikate) |
| `allow_docker_socket` | `false` | Sockets von Container-Runtimes sind root-äquivalent (O4), eigens freizugeben: Docker, Podman, containerd, CRI-O, BuildKit, libvirt, LXD/Incus (nach Name oder Verzeichnis) |

- Ein Hostname wird einmal aufgelöst; **jede** Adresse muss erlaubt sein, verbunden wird mit der geprüften Adresse
  (kein DNS-Rebinding zwischen Prüfung und Verbindung). Weiterleitungen folgen nur innerhalb der erlaubten Ziele,
  höchstens drei.
- Pfade wie bei den Log-Globs (ADR 0030, M3-05): segmentweise, Symlinks aufgelöst und erneut geprüft; immer gesperrt
  bleiben State-Verzeichnis, `/etc/sermon`, `/proc`, `/sys`, `/dev` und `/run/sermon` (Socket des Root-Helpers).
- Der Server erfährt das Veto (`vetoed` bzw. `invalid_config: Ziel nicht erlaubt`) und die UI zeigt es.

### Discovery

- Quellen, die der Agent ohnehin liest: lauschende TCP-Ports (`/proc/net/tcp`, `tcp6`), Prozessnamen, aktive Units.
  Ports lassen sich ohne Rechte keinem Prozess zuordnen; ein Hinweis nennt deshalb die Anlässe einzeln.
- Hinweis = Modul-ID, Anlässe (etwa `process:nginx`, `port:80`, `unit:nginx.service`) und optional Vorgaben für das
  Formular (Port); keine Rohdaten, höchstens 32 Hinweise. Geprüft alle 10 min, gesendet bei Änderung (`DiscoveryHints`).
- Der Agent aktiviert nichts; die UI fragt.

### Zugangsdaten (Option 1)

- Im Server mit `secrets.Box` versiegelt, gebunden an Org, Gruppe, Modul und Feld (AAD). Die UI bekommt nie einen Wert
  zurück, nur „gesetzt“ oder „nicht gesetzt“; das Audit-Log nennt das Feld, nie den Wert.
- Zum Agent in einer **eigenen Nachricht `ModuleSecrets`** (nicht in `AgentConfig`): nach jedem Aufbau der Session und
  bei Änderung. `Debug` der Nachricht ist in Rust geschwärzt; protobuf-go beachtet `debug_redact` nicht (Nachtrag
  M5-05 und M5-33).
- Der Agent speichert die Konfiguration ohne Geheimnisse (ADR 0030); Geheimnisse hält er nur im Speicher, nach einem
  Neustart kommen sie mit der nächsten Session. Ins WAL und in Logs gelangen sie nicht (Tests lesen die Dateien).
- „Ende-zu-Ende“ in KONZEPT §15 heißt damit: zwischen Server und Agent ohne Stelle dazwischen, die entschlüsselt. Gegen
  einen kompromittierten Server schützt keine der Optionen; die UI rät zu Monitoring-Usern mit wenigen Rechten.

## Konsequenzen

- Positiv: ein Vertrag, ein Formular-Generator und eine Prüfung für alle Module; neue Parameter ohne Proto-Änderung;
  die lokale Seite begrenzt, wohin Module dürfen – ab Werk nur Loopback.
- Negativ / Risiken:
  - Ein Modul mit Endlosschleife ohne `.await` hält den async-Thread an (Option 1 isoliert nur Panics und Wartezeiten).
    Gegenmaßnahme: Parser laufen auf begrenzten Eingaben, sind gefuzzt, und Schleifen über fremde Daten sind begrenzt;
    die Review jedes Moduls prüft das.
  - Speicher eines Moduls ist nicht vom Agent getrennt; die Größengrenzen und das Budget in der Demo (M5-31) halten ihn.
  - Wer eine nicht-lokale Datenbank überwachen will, muss `module_targets` auf dem Host erweitern – gewollt.
- Security-Auswirkungen: neue Grenze TB7 im Threat Model (T107 bis T111); Zugangsdaten der Module sind Teil von A10.
  Der Docker-Socket bleibt eigens freizugeben (O4).
- Folgearbeiten: Protokoll (M5-02), Laufzeit und Veto (M5-03), Discovery (M5-04), Zugangsdaten (M5-05), Server
  (M5-06), UI (M5-07).

## Nachtrag M5-04 (Discovery im Agent)

- **Quellen:** `/proc/net/tcp` und `tcp6` (nur `LISTEN`), `/proc/net/unix` (nur lauschende Sockets mit Pfad),
  `/proc/<pid>/comm` und die laufenden Dienste aus `systemctl list-units --type=service --state=running` – dasselbe
  `systemctl` mit festen Argumenten, leerer Umgebung und Zeitgrenze wie bei den fehlgeschlagenen Units (M2-22); kein
  Modul startet dafür etwas. Je Art höchstens 1 024 Einträge, höchstens 32 768 Prozesse. Ohne systemd (Alpine) gibt es
  keine Units; schlägt `systemctl` fehl, gelten die Units des letzten Laufs.
- **Unix-Sockets** sind kein Anlass (das Protokoll kennt nur `process:`, `port:`, `unit:`); ein Modul nutzt sie für die
  Vorgabe im Formular (etwa den Pfad eines Sockets).
- **Vertrag:** `Module::discover(&HostFacts) -> Option<Discovered>` (ab Werk `None`). `Discovered::evidence` setzt einen
  Prozess oder eine Unit voraus – ein Port allein ist irgendein Dienst – und nimmt lauschende Ports als weitere Anlässe.
  Ein Panic in `discover` kostet nur den Hinweis dieses Moduls. Anlässe außerhalb des Zeichensatzes des Protokolls
  fallen weg, höchstens acht je Hinweis; eine Vorgabe, die kein JSON-Objekt ist oder 1 KiB übersteigt, entfällt.
- **Senden:** einmal nach dem Start (der Server kennt die letzte Liste nicht), danach nur bei Änderung, auch eine leere
  Liste; gepuffert im WAL wie die Gesundheit (`Outbox::push_discovery_hints`). Mit `allow_modules = false` läuft keine
  Discovery.

## Nachtrag M5-08 (HTTP-Client und Checks)

- **Ein Client für alle Module** (`sermon_modules::http::Client`): HTTP/1.1 von hyper (über tonic schon im Baum),
  rustls mit ring; keine neue Crate. Nur `GET`, eine Anfrage je Verbindung, kein `Accept-Encoding` (nichts zu
  entpacken). Grenzen: ein Timeout für die Anfrage mit allen Weiterleitungen, 1 MiB Body, 64 KiB und 64 Header.
- **Weiterleitungen** höchstens drei, jede über `Veto::resolve`; nie von HTTPS zu HTTP; `Authorization` nur an
  Schema, Host und Port der Konfiguration. Ein Ziel außerhalb des Vetos ist eine Weigerung (`vetoed`), keine
  ausgefallene Gegenstelle.
- **TLS:** CAs des Systems oder eine CA-Datei unter `module_file_prefixes`; ohne Prüfung nur ausdrücklich
  (`tls_verify: false`), die Signaturen des Handshakes prüft rustls dennoch.
- **Zeit:** `Run::now()` liefert die Uhr der Laufzeit (`Clock`), etwa für die Restlaufzeit eines Zertifikats.
- **IDs:** Ein Modul heißt nicht wie ein Präfix der Collectors (`tcp`, `systemd`, `system`, `network` …), sonst
  mischten sich die Metriken; daher `http_check` und `tcp_check`.
- **Features:** jedes Modul hinter einem Cargo-Feature seines Namens, alle in `default`; der Client hinter `http`.

## Nachtrag M5-06: Module im Server

- **Einstellungen je Gruppe** in `module_settings` (RLS): an/aus, Intervall in ganzen Sekunden (10 s bis 1 h), die
  Konfiguration als geprüftes JSON ohne Zugangsdaten und ohne Vorgaben (die setzt der Agent aus seinem Schema ein,
  ein neuerer Agent darf andere haben). Höchstens 32 Module je Gruppe. Ändern nur Admins für alle Gruppen
  (`manage_modules`) mit Step-up; jede Änderung erhöht den Zähler der Org in derselben Transaktion und steht im
  Audit-Log (Modul, an/aus, Intervall – nicht die Konfiguration, sie kann interne Namen nennen).
- **Prüfung im Server** mit derselben Teilmenge wie der Agent (`server/internal/domain/module`). Beide lesen dieselben
  Testfälle (`agent/crates/sermon-modules/testdata/schema-vectors.json`) und melden dieselben Gründe, so sieht ein
  Admin denselben Text wie später der Agent. Ein Modul, das der Server nicht kennt, ist `NOT_FOUND`.
- **Je Node nur, was sein Agent eingebaut hat:** Der Server speichert `Hello.modules` am Node und schickt nur diese
  Module. Hat ein Agent nach einem Update andere Module, bekommt er seine Konfiguration erneut, auch in derselben
  Version: Der Server hatte weggelassen, was der alte Agent nicht ausführen konnte. Das Formular der Gruppe bietet die
  Module an, die ihre Nodes eingebaut haben (das Testmodul eines Release-Agents gibt es also nicht).
- **Gesundheit und Hinweise:** Je Node gilt der neueste Bericht und ersetzt den vorigen. Die Ingest schreibt ihn erst
  beim nächsten Flush (alle 2 s), der neueste gewinnt: Ein Agent kann den Server nicht bei jedem Batch schreiben lassen.
  Einträge unbekannter Module fallen weg, Gründe laufen durch `textsafe` und bleiben in 256 Byte, ein Vorschlag für das
  Formular wird gegen das Schema geprüft (ohne Pflichtfelder) und sonst verworfen. Lesen dürfen Viewer der Gruppe des
  Nodes; die offenen Hinweise der Fleet nennen nur Module, die der Agent eingebaut hat und die Gruppe nicht betreibt.
- **Katalog der Metriken:** Jedes Modul nennt seine Metriken in `agent/crates/sermon-modules/metrics/<id>.json` (Name
  `sermon_<id>_…`, Einheit, Aggregation, Labels); `just gen` kopiert die Datei in den Server, der sie in den Katalog
  aufnimmt (Bereich `module`). So bringt ein neues Modul seine Metriken mit, ohne dass jemand den Katalog im Server
  ändert; ein Test im Agent prüft, dass die Samples eines Moduls in seiner Datei stehen.

## Nachtrag M5-10 (systemd)

- „Kein Modul startet Programme“ bleibt: Den Zustand von Units bekommt ein Modul über den Port `Systemd` in
  `Setup.host`, den der Agent mit demselben `systemctl` wie der Collector der fehlgeschlagenen Units erfüllt (M2-22:
  feste Argumente, leere Umgebung, Zeitgrenze, begrenzte Ausgabe). Erlaubt ist nur `systemctl show` mit festen
  Eigenschaften (`Id`, `LoadState`, `ActiveState`, `SubState`, `NRestarts`) für höchstens 32 geprüfte Unit-Namen nach
  `--`. Ein eigener D-Bus-Client wäre eine schwere neue Abhängigkeit für dieselbe Auskunft.

## Nachtrag M5-19 (Prometheus-Scraper)

- Der Katalog bleibt geschlossen (KONZEPT §8): Fremde Metriken werden **keine eigenen Namen**. Jede Serie landet in
  `sermon_prometheus_gauge` oder `sermon_prometheus_rate` (Counter je Sekunde) mit den Labels `target` (Endpunkt),
  `name` (fremder Name) und `series` (fremde Labels, sortiert und escaped, höchstens 256 Byte). Verworfen: Namen
  `sermon_prometheus_<fremd>` – sie brauchten einen offenen Katalog im Server, eine Liste der Namen je Node für die
  UI und machten Einheiten zur Vermutung.
- Grenzen: höchstens 8 Endpunkte, je Endpunkt `max_series` (ab Werk 50), zusammen unter den 256 Samples eines Laufs;
  ausgelassene Serien zählt `sermon_prometheus_dropped_series`.

## Nachtrag M5-05: Zugangsdaten

- **Mit der Einstellung gesetzt:** `SetGroupModule` nimmt neue Werte (`secrets`) und zu entfernende Felder
  (`clear_secrets`) mit; eine Transaktion, ein Step-up, die Pflichtprüfung sieht gespeicherte und neue Werte. Ein
  eigener RPC hätte ein Pflicht-Geheimnis vor der Einstellung verlangt.
- **Versiegelt** in `module_secrets` (RLS, Fremdschlüssel auf die Einstellung: weg mit ihr), AAD
  `module_secret:<org>:<gruppe>:<modul>:<feld>`. Ein Wechsel des Hauptschlüssels: Werte unter einem früheren Schlüssel
  gehen auf, solange er in der Schlüsseldatei steht; neu eingegeben werden sie mit dem aktuellen versiegelt.
- **Zustellung:** nach jedem Hello und vor jeder neuen Konfiguration – auch ein leerer Satz, der alte Werte beim Agent
  löscht –, nur für eingebaute Module der eigenen Gruppe; geöffnet erst in der Session des Agents.
- **Ausgabe:** In Rust hat `ModuleSecret` ein eigenes `Debug` ohne Wert. protobuf-go schwärzt `debug_redact` in
  `String()` nicht; der Server gibt Nachrichten der Agents deshalb nie aus (Logs nennen Modul und Feld), der Test der
  Agent-Binary liest die Logs von Server und Agent auf den Klartext.

## Nachtrag M5-33 (Review A: Veto, Laufzeit, Zugangsdaten)

- **Kein DNS außerhalb des Vetos:** Ein Name wird nur aufgelöst, wenn `module_hosts` ihn erlaubt (ab Werk nur
  `localhost`); Adressen prüft der Agent ohne DNS-Anfrage. Sonst bekäme ein kompromittierter Server über die
  Gesundheitsgründe heraus, welche internen Namen es gibt und wohin sie zeigen. Eine Weigerung nennt deshalb keine
  aufgelöste Adresse und keinen Pfad, auf den ein Link zeigt, und klingt bei einem Namen, den es nicht gibt, genauso wie
  bei einem, der außerhalb von `module_targets` liegt. Wer andere Namen braucht, trägt sie ein (`*.svc.example.org`).
- **Ports:** `module_ports` begrenzt die TCP-Ports, ab Werk auf die Dienste der Module (Web, Datenbanken, TLS-Dienste,
  Exporter `9090–9999`). Loopback ist nicht harmlos: Dort lauschen oft Dienste ohne Anmeldung, manche handeln schon bei
  einem `GET` (Jolokia `8778`, Solr `8983`, Consul `8500`, etcd `2379`, das Kubelet `10255`, Docker `2375`). Ein Server
  kann ab Werk weder alle Ports von Loopback abtasten noch diese Dienste erreichen. Verworfen: `http_check` und
  `tcp_check` lokal abschaltbar zu machen – das träfe nur zwei Module, der Scraper und die Statusseiten nehmen ebenfalls
  freie URLs. Die Statusseiten von nginx und Apache nehmen keine Query (Apache nur `?auto`).
- **Restrisiko:** Auf erlaubten Ports wählt der Server weiter Pfad und Query (`http_check`, `prometheus`); ein Dienst auf
  Port 80 oder 8080, der schon bei einem `GET` etwas ändert, bleibt erreichbar. Zurück kommen nur Status, Dauer und die
  geparsten Metriken. Wer das nicht will, verkleinert `module_ports` oder setzt `allow_modules = false`.
- **Pfade:** Der Pfad, wie er konfiguriert ist, muss unter einem Präfix liegen, bevor der Agent die Platte anfasst;
  danach wird er aufgelöst und erneut geprüft. Dateien öffnet der Agent mit `O_NOFOLLOW` und `O_NONBLOCK`, nur reguläre
  Dateien, und prüft die geöffnete Datei noch einmal (wohin der Deskriptor zeigt, `/proc/self/fd`): Ein Link, der
  zwischen Prüfung und Öffnen eingesetzt wird, fällt auf. Sockets prüft er vor jeder Verbindung (auch die der
  Datenbanken) und lehnt sie in Verzeichnissen ab, in die jeder schreiben darf (`/run/lock`, `/tmp`), ebenso Links, die
  ins Leere zeigen. Gesperrt bleiben zusätzlich das konfigurierte State-Verzeichnis und das Verzeichnis der
  `agent.toml`, wie geschrieben und aufgelöst.
- **Laufzeit:** Ein Panic in `Module::build` oder `Instance::timeout` gilt wie einer im Lauf als Absturz: gemeldet und
  nach der Pause neu gebaut.
- **Werte der Zugangsdaten** prüft auch der Agent gegen ihr Feld im Schema (Länge, Steuerzeichen, Muster, wie
  `CheckSecret` im Server); ein Wert außerhalb hält das Modul mit `invalid_config` an, der Grund nennt ihn nie.
- **Zugangsdaten je Gruppe:** Der Server schickt nur die Zugangsdaten eingebauter Module, die in der Gruppe an sind;
  wer ein Modul abschaltet, nimmt seine Zugangsdaten bei der nächsten Version von den Agents. Gewollt bleibt: Jeder
  Node einer Gruppe bekommt alle Zugangsdaten ihrer laufenden Module, auch wenn der Dienst nur auf einem Node läuft –
  ein kompromittierter Node kennt sie also. Wer das trennen will, legt Gruppen je Satz von Zugangsdaten an.
- **Wer die Konfiguration sieht:** `GetNodeModules` und `ListModuleHints` geben Konfiguration, Namen gesetzter
  Zugangsdaten und Vorschläge der Discovery nur mit `manage_modules` heraus (sie nennen interne Hosts, User und Pfade);
  Viewer sehen Modul, an/aus, Intervall, Gesundheit und die Anlässe eines Hinweises.
- **Logs des Servers:** Ein `ReplaceAttr` der Handler (`internal/platform/logredact`) gibt jede Protobuf-Nachricht als
  Text ohne die Felder mit `debug_redact` aus, auch verschachtelt; die Regel „Nachrichten der Agents nie loggen“ hängt
  damit nicht mehr allein an der Disziplin.

## Nachtrag M5-33 (Review B: Clients der Module)

Das Veto prüft, wohin ein Modul sich verbindet, nicht, wer dort antwortet: Ist ein Dienst gestoppt, kann jeder lokale
Benutzer seinen Port auf Loopback belegen (über 1024 ohne Rechte). Daraus folgt für die Clients der Module:

- **Datenbanken:** Die Anmeldung von PostgreSQL ist ein reiner Zustandsautomat (`postgres::wire::Login`): nach
  SCRAM-Start nur Server-First (einmal), dann die geprüfte Signatur, dann `AuthenticationOk`; Parameter und
  `ReadyForQuery` erst danach. Neue Einstellung `auth` (wie `require_auth` von libpq, ab Werk `scram-sha-256`; `md5`
  und `password` nur ausdrücklich, Klartext nur über den Socket oder `tls = verify`). Die volle Anmeldung von
  `caching_sha2_password` schickt das Passwort nur noch über den Socket oder geprüftes TLS, nicht bei `no_verify`.
  `tls` ohne Wert heißt `off` auf Loopback und am Socket, sonst `verify`; `ca_file` (unter `module_file_prefixes`)
  für eigene CAs. Gefuzzt: `db_logins`.
- **Bleibt (dokumentiert):** Redis `AUTH` schickt das Passwort im Klartext, Prometheus das Bearer-Token an jeden
  Listener, `mysql_native_password` und SCRAM erlauben dem Fremden das Durchprobieren schwacher Passwörter – das liegt
  an den Protokollen. Die Hilfe empfiehlt den Socket, lange Zufallspasswörter und User mit den kleinsten Rechten. Eine
  Prüfung des Eigentümers des lauschenden Sockets (`/proc/net/tcp` → `/proc/<pid>/fd`) braucht Rechte, die der Agent
  nicht hat, und wurde nicht gebaut.
- **Fremde Daten in Labels und Logs:** Die Laufzeit ersetzt unsichtbare Zeichen (Unicode Cf, Zl, Zp) in Label-Werten
  durch U+FFFD, der Ingest des Servers ebenso. Der Prometheus-Scraper hat je Endpunkt feste Plätze für seine Serien.
  Die Ausgabe der Container nimmt höchstens die halbe Log-Rate des Nodes und je Container und Lauf 312 Zeilen, ohne
  Zeilen stillschweigend zu überspringen (`sermon_docker_socket_log_gaps`). Eine Nachricht, die an ihrer Grenze
  gekürzt wird, verliert das angeschnittene Wort ganz (bis 1 KiB zurück): Die Redaction läuft danach und erkennt einen
  halben Schlüssel nicht.

## Nachtrag V1-13 (offene Hinweise aus M5-33)

Der Agent läuft auf **einem** Thread (`current_thread`, Speicherbudget); was dort blockiert, hält nicht nur das Modul,
sondern den ganzen Agent an. Deshalb:

- **Blockierende Dateisystem-Aufrufe** des Vetos (`canonicalize`, Metadaten) und das Lesen von CA-Dateien laufen nicht
  mehr auf dem Executor: `Module::build` läuft als Ganzes auf einem Thread für blockierende Arbeit (`spawn_blocking`);
  dauert es länger als 30 s (ein Pfad auf einem hängenden Mount, FUSE unter `/run/user`), meldet die Laufzeit das Modul
  als `hung` und wartet weiter – abbrechen lässt sich ein solcher Thread nicht. Sockets prüft ein Lauf über
  `Run::socket` (Redis, PostgreSQL, MySQL, Docker-Socket); bis die Prüfung zurückkommt, gilt das Modul wie bei
  `Run::blocking` als hängend und startet keinen weiteren Lauf, es bindet also höchstens einen Thread.
- **Namensauflösung** (`getaddrinfo`) lässt sich nicht abbrechen; ein Lauf, der abläuft, lässt sie weiterlaufen. Für alle
  Module laufen höchstens acht zugleich auf eigenen Threads, jede behält ihren Platz, bis sie zurückkommt; weitere
  warten im Budget ihres Laufs. Mit `module_hosts` (ab Werk `localhost`) ist der Fall ohnehin klein.
- **Ein Future, das nie abgibt**, bleibt Restrisiko (Konsequenzen oben): Auf dem einen Thread kann es keine Laufzeit
  erkennen, auch kein `hung`. Gegenmaßnahme bleiben begrenzte Parser, Fuzzing und die Review jedes Moduls.
- **Zugangsdaten im Speicher:** Der Agent hält jede Zugangsangabe als `sermon_modules::Secret` (`Zeroizing<String>`
  aus dem Crate `zeroize`, RustCrypto, Apache-2.0/MIT, gepflegt; rustls bringt dieselbe Version ohnehin in den Build,
  `cargo deny` ohne Befund) und nullt sie beim Verwerfen: im Satz der Zugangsdaten (`Secrets`), in den Kopien, die
  Module behalten (Passwörter von PostgreSQL, MySQL und Redis, SCRAM, der Header des Bearer-Tokens), im `AUTH`-Rahmen von
  Redis und für Werte, die der Agent beim Empfang verwirft. Ein eigener Wrapper wäre derselbe Code ohne die Barrieren
  gegen das Wegoptimieren. Nicht erreicht werden Kopien in fremden Puffern: TLS, HTTP/2 und Protobuf beim Empfang,
  `HeaderValue` in hyper, die Nachrichten der Datenbank-Anmeldungen und der Kernel. Core-Dumps des Agents sind aus
  (`LimitCORE=0`, OpenRC `rc_ulimit="-c 0"`).
- **TLS für Redis:** Redis nutzt `sql::Target` und `sql::Security` der Datenbank-Module: `tls` (`off`, `verify`,
  `no_verify`; ohne Wert `off` auf Loopback und am Socket, sonst `verify`), `ca_file` unter `module_file_prefixes`, kein
  TLS über den Socket. Mit `verify` geht `AUTH` nur an den Dienst mit dem passenden Zertifikat.
- **Serien des Scrapers im Server:** Der Ingest zählt die Serien von `sermon_prometheus_gauge` und `…_rate` eigens,
  über das aktive Fenster (48 h) und über Reconnects: je Endpunkt (`target`) höchstens 250, je Node höchstens 1 000 und
  höchstens die Hälfte seines Serien-Limits (auch bei einer kleineren Quote der Org). Sie zählen weiter auch gegen das
  Limit des Nodes; so bleibt dessen andere Hälfte immer den eigenen Serien. Der Agent hält je Endpunkt feste Plätze,
  die nach einer Stunde Abwesenheit frei werden – über 48 h könnten sich sonst Tausende Serien ansammeln.
- **Muster im Schema:** `\d`, `\w`, `\s`, `\b` (und ihre Gegenteile) liest Rust als Unicode, Go als ASCII; `\p` gibt es
  nur mit Unicode-Tabellen. Beide Prüfungen lehnen sie in Schemas ab (gemeinsame Testfälle), damit Agent und Server
  dieselben Werte annehmen; Klassen schreibt man aus (`[0-9]`).
- **Server:** Ob eine Änderung ihre Pflicht-Zugangsdaten behält, prüft `SetGroupModule` in der Transaktion des Stores
  unter einer Sperre des Moduls der Gruppe (`pg_advisory_xact_lock`), die auch das Entfernen nimmt; vorher wird nur
  geprüft, was ohnehin falsch wäre. Alle Felder für Zugangsdaten aller Module passen in eine `ModuleSecrets`-Nachricht
  (64, Test), keins fällt still weg.

## Nachtrag V1-25 (Vorschläge ausblenden)

- **Je Modul und Gruppe** in `module_hint_dismissals` (RLS, mit der Gruppe gelöscht, im Backup): Ein ausgeblendeter
  Vorschlag fehlt für alle Mitglieder in der Fleet und am Node; die Einstellungen der Gruppe listen ihn mit „Wieder
  anzeigen“. Gefiltert wird in der Abfrage, die Grenze von 500 Hinweisen der Fleet zählt nur offene.
- **Wer:** wie die Einstellungen `manage_modules` (Admins für alle Gruppen), keine neue Action; Audit `module.hint_dismiss`
  bzw. `module.hint_show` nur, wenn sich etwas ändert. **Ohne Step-up:** Ausblenden ändert keine Einstellung und nichts
  an den Agents, die Version der Konfiguration bleibt.
- **Bleibt ausgeblendet,** bis ein Admin den Vorschlag wieder anzeigt – auch wenn der Agent andere Gründe meldet oder
  das Modul ein- und wieder ausgeschaltet wird. Gründe zu vergleichen wäre unscharf (Ports und Units wechseln mit jedem
  Bericht) und brächte den Vorschlag ungefragt zurück.

## Nachtrag V1-26 (Node in eine andere Gruppe verschieben)

Die Gruppe eines Nodes kam bisher nur aus dem Enrollment-Token. Sie bestimmt Rechte (ADR 0017), Konfiguration, Module
und Zugangsdaten – ein Wechsel ist also eine Entscheidung über Sichtbarkeit und Geheimnisse.

- **Recht:** neue Action `move_nodes` (Admin, je Gruppe), verlangt auf der alten **und** der neuen Gruppe; Step-up und
  Audit `node.move` (alte und neue Gruppe, Hostname). Admins nur der neuen Gruppe finden den Node nicht (`NOT_FOUND`),
  Admins nur der alten dürfen nicht (`PERMISSION_DENIED`). Ein eigenes Recht statt `manage_node_lifecycle`, weil es
  zwei Gruppen betrifft. RPC `NodeService.MoveNode`; die Session nennt die Gruppen (`move_group_ids`).
- **Eine Transaktion** (`NodeMoveStore`): erst die Sperre der Updates der Org (wie das Abbrechen eines Rollouts,
  M4-31), dann der Node in den Gruppen des Aufrufers und die Zielgruppe darin (sonst `NOT_FOUND`), `group_id` ändern,
  die Version der Org erhöhen, Audit. Ein Node in seiner Gruppe bleibt, wie er ist (kein Audit, keine Version).
- **Agent:** Die neue Version geht sofort an die Sessions dieser Instanz, an andere bei ihrer Nachprüfung (≤ 1 min).
  Vor der Konfiguration kommt der vollständige Satz `ModuleSecrets` der neuen Gruppe; der Agent ersetzt seinen Satz als
  Ganzes, die Zugangsdaten der alten Gruppe bleiben also nicht bei ihm. Die Abfragen lesen die Gruppe des Nodes in jeder
  Anweisung neu: Nach dem Commit liefert keine mehr Werte der alten Gruppe. Die Session ordnet zugleich die Live-Werte
  des Nodes im Ring-Puffer der neuen Gruppe zu (`Session.Regroup`), die alte sieht sie nicht mehr.
- **Rollouts:** Steckt der Node in einem Schritt eines Rollouts (Update, Neustart, Health-Check, Update des Agents),
  wird das Verschieben abgelehnt (`FAILED_PRECONDITION`): Der Rollout der alten Gruppe fände ihn nicht mehr und ließe
  ihn am Health-Check scheitern (mit `stop_on_failure` stünde der ganze Rollout). Wartende Plätze werden übersprungen
  („moved to another group“). Ein Plan des Orchestrators, der vor dem Verschieben geladen wurde, wird beim Speichern
  verworfen, sobald einer seiner wartenden oder laufenden Nodes oder ein Befehl einen Node außerhalb der Gruppe des
  Rollouts nennt; die nächste Runde plant neu. Die Update-Policy der neuen Gruppe gilt ab ihrem nächsten Fenster, ein
  dort laufender Rollout nimmt ihn nicht auf (seine Nodes stehen bei Beginn fest).
- **Alerts:** Instanzen hängen am Node, nicht an der Gruppe. Gilt ihre Regel auch für die neue Gruppe, bleiben sie
  (mit Quittung); eine Regel nur der alten Gruppe beendet sie in der nächsten Runde der Engine. Routing,
  Wartungsfenster und Policies wählen nach der aktuellen Gruppe.
- **Silences** bleiben unverändert: Eine Silence der alten Gruppe – auch eine, die den Node nennt (Nodes verlangen ihre
  Gruppen) – trifft ihn nicht mehr. Verworfen: den Node aus solchen Silences zu streichen – eine Silence ohne Nodes gälte
  danach für die ganze alte Gruppe.
- **Ausgeblendete Vorschläge** (V1-25) gelten je Gruppe: Es zählen die der neuen.
- **Nicht** verschoben wird ein Node, der zum Löschen vorgemerkt ist. Tags, Zertifikate, Identität und die Historie
  (Metriken, Events, Alerts, Logs) bleiben beim Node und sind ab sofort für die neue Gruppe sichtbar; der Verlauf der
  Rollouts der alten Gruppe behält seinen Eintrag.

## Nachtrag V1.1-07 (Discovery ohne Dienste in Containern)

- **Anlass:** Der Agent sieht alle Prozesse des Hosts, auch die in Containern. Ein Image mit internem nginx führte zum
  Vorschlag `nginx` mit `http://127.0.0.1/nginx_status`, eine Adresse, die es auf dem Host meist nicht gibt.
- **Entscheidung (Product Owner, 2026-12-14):** Prozesse in einem anderen Container als dem des Agents begründen keinen
  Vorschlag, auch keinen eigenen „in Container X“. Container überwacht `docker_socket`.
- **Erkennung:** `/proc/<pid>/cgroup` (lesbar ohne Rechte, über `ProcRoot`), zuerst die Zeile `0::`, sonst die erste
  von cgroup v1, die einen Container nennt. Ein Container ist der Pfad bis zum innersten Segment mit einer Id aus 64
  Hex-Ziffern, allein (`/docker/<id>`, cgroupfs) oder als `<runtime>-<id>[.scope]` (Docker, Podman, containerd,
  CRI-O mit dem systemd-Treiber). Verglichen wird mit dem Container des Agents (`/proc/self/cgroup`): Ein Agent in
  einem Container mit `cgroup: host` (die Hosts der Demo) sieht die Dienste seines eigenen Containers weiter, aber
  nicht die von Containern darin.
- **Ohne Datei:** Eine `cgroup`-Datei, die sich nicht lesen lässt, zählt wie bisher als Host. Ein gehärtetes `/proc`
  versteckt so keine Dienste.
- **Nicht erkannt:** LXC und systemd-nspawn (Container mit eigenem System, ohne Id im Pfad); dort läuft der Agent
  meist selbst.
