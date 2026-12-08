# 0047 – aws-lc-rs als Kryptografie des Agents

- Status: accepted
- Datum: 2026-12-08
- Bezug: KONZEPT.md §6, §18; ADR 0002, ADR 0010, ADR 0038; IMPLEMENTIERUNGSPLAN V1-15; Threat Model T142

## Kontext

Der Agent nutzte für TLS und seine übrige Kryptografie *ring* (ADR 0010: kein OpenSSL, baut mit zig für musl). ADR
0002 hatte den Wechsel offengelassen: Der Standard-Provider von rustls ist `aws-lc-rs`, damals mit CMake beim
Cross-Build. Mit rustls 0.23.48 (Renovate, 2026-12-07) ist `rustls::crypto::ring::default_provider()` veraltet („no
support for post-quantum algorithms“). Der Agent baut mit `-D warnings` nicht mehr, und rustls bietet für *ring* keinen
Nachfolger.

*ring* hat keinen Schlüsselaustausch, der Quantenrechnern standhält. Wer heute den Verkehr zwischen Agent und Server
mitschneidet (Logs, Security-Events, Prozesse, Zugangsdaten der Module), könnte ihn später entschlüsseln („harvest now,
decrypt later“). Der Go-Server bietet seit Go 1.24 den hybriden Austausch `X25519MLKEM768` an, ab Werk an erster
Stelle.

## Optionen

1. *ring* behalten und die Warnung an den Aufrufen unterdrücken – keine Arbeit, aber kein Post-Quantum, und der
   Provider läuft in rustls aus.
2. rustls bei 0.23.46 festhalten – verschiebt die Entscheidung nur.
3. **aws-lc-rs** für den Agent – `X25519MLKEM768` zuerst, der Standard von rustls; kostet C-Code von AWS-LC im
   Agent und eine größere Binary.

## Entscheidung

Option 3 (Product Owner, 2026-12-08: „jetzt“, vor v1.0):

- **Agent:** rustls, tokio-rustls, rustls-webpki und rcgen nutzen `aws-lc-rs` (rustls mit `prefer-post-quantum`).
  Auch die übrige Kryptografie des Agents kommt von `aws-lc-rs`: SCRAM der Datenbank-Module (`digest`, `hmac`,
  `pbkdf2`), der Hash von MySQL, SHA-256 der Fingerprints, die Zufallszahlen des Backoffs. Die API ist mit *ring*
  gleich.
- **Root-Helper:** behält *ring*. Er prüft nur Ed25519-Signaturen (minisign), hat kein TLS, und in den Prozess mit
  root-Rechten soll kein C-Code ohne Not.
- **Build:** `aws-lc-sys` baut mit dem `cc` von zig (cargo-zigbuild), ohne CMake und ohne bindgen, statisch für musl
  amd64 und arm64 – wie jemalloc seit ADR 0038.
- **Lizenzen:** ISC, Apache-2.0, MIT, BSD-3-Clause (cargo-deny); keine OpenSSL-Lizenz mehr in `aws-lc-sys`.

## Konsequenzen

- **Positiv:** Agent ↔ Server verhandelt `X25519MLKEM768`; der Provider ist der Standard von rustls und bleibt gepflegt.
- **Negativ:**
  - Der Agent wird größer: amd64 7,2 → 10,9 MB (AWS-LC bringt Assembler für mehrere CPU-Generationen), arm64
    7,6 → 9,0 MB.
  - Er enthält C-Code und Assembler von AWS-LC (gepflegt von AWS, abgeleitet von BoringSSL).
  - Ein Update von AWS-LC braucht ein Agent-Release (wie jede Abhängigkeit, ADR 0002).
- **Security:**
  - Mitgeschnittener Verkehr bleibt auch gegen spätere Quantenrechner vertraulich (T142).
  - Die Authentifizierung (Zertifikate, Signaturen) bleibt klassisch (ECDSA/Ed25519); Post-Quantum-Signaturen gibt es
    in TLS und bei den Zertifikaten noch nicht.
  - Der Helper ändert sich nicht.
- **Tests:**
  - `sermon-transport/tests/tls.rs`: Der Provider bietet `X25519MLKEM768` zuerst, und ein Server, der nur diese Gruppe
    kennt, wird erreicht. Mit *ring* waren beide rot.
  - `TestAgentAPI_NegotiatesThePostQuantumKeyExchange` (Server): Die Agent-API verhandelt die Gruppe. Mit fest
    eingestellten Kurven ohne sie ist er rot.
  - `just e2e-agent` gegen den echten Server.
  - Statische Builds mit jemalloc (`just build-agent`).
