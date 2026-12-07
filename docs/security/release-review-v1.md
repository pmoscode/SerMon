# Review des Release-Prozesses (V1-15)

Stand 2026-12-07, Prüfstand `1.0.0-rc.8`. Gelesen (ohne Änderungen, nur lesende Aufrufe der GitHub-API):

- die Workflows `release.yml`, `release-please.yml`, `release-pr.yml` sowie die Teile von `ci.yml`, `security.yml`
  und `nightly.yml`, die in ein Release fließen
- die Skripte `scripts/release-*.sh`, `scripts/verify-release.sh`, `deploy/compose/use-release.sh`,
  `scripts/build-repos.sh` und `scripts/package-agent.sh`
- `packaging/`, `deploy/compose/server.Dockerfile` sowie die Prüfung der Self-Updates im Helper
- die Einstellungen: Environment `release`, Rulesets, Actions-Richtlinie

Methode: Checkliste `sermon-security-review` §3, §6, §9 und §11, dazu die Release-spezifischen Punkte (Gate, Übergabe
zwischen den Jobs, Vertrauensanker, Downgrade).

Kein kritischer Befund. Was der Prüfer nur aus dem Code ablesen konnte und wie es jetzt steht:

| # | Schwere | Befund | Stand |
|---|---|---|---|
| 1 | hoch | Wer einen Zweig und einen Tag `v*` pushen kann, bekommt mit einem geänderten `release.yml` ein Image mit derselben Sigstore-Identität wie ein echtes Release – ohne Freigabe; `use-release.sh` prüfte nur diese Identität | behoben (T141): zweite Freigabe `sign-digest` signiert den Digest mit dem Release-Schlüssel; `use-release.sh` und `verify-release.sh` verlangen das |
| 2 | mittel | `main` ungeschützt: „Commit auf `main`“ und „gemergter Release-PR“ im Gate fangen nur Versehen | V1-16 nach dem Release (Product Owner, 2026-12-07) |
| 3 | niedrig | SLSA-Generator per Tag, mit Schreibrechten | Rest in T124 |
| 4 | niedrig | Actions-Richtlinie erlaubt alle Actions, kein Zwang zum Pinnen per SHA | Einstellung des Product Owners, offen |
| 5 | niedrig | Admins dürfen die Environment `release` umgehen | Einstellung des Product Owners, offen |
| 6 | niedrig | Die Checkliste der Freigabe vertraute dem, was der Lauf über sich sagt | behoben: vor jeder Freigabe den Commit des Laufs mit dem Merge auf `main` vergleichen (`docs/release.md`) |
| 7 | niedrig | cosign 2.x meldet „keine Signaturen“, als wäre das Release unsigniert | behoben: `use-release.sh` nimmt dann den Container, `verify-release.sh` verlangt v3; dazu OpenSSL mit Ed25519 (LibreSSL) |
| 8 | niedrig | Werkzeuge der Repos im Signier-Job in ihrer aktuellen Version | Rest in T124 |
| 9 | niedrig | Die verschlüsselte Sicherung der Schlüssel (`*.age`) war nicht in `.gitignore` | behoben |
| 10 | Hinweis | `verify` läuft erst nach dem Veröffentlichen | offen (nach v1.0) |
| 11 | Hinweis | `verify-release.sh` prüft die apk-Repos nicht selbst (die signierte Liste der Schlüssel deckt sie) | offen (nach v1.0) |
| 12 | Hinweis | `install.sh`: `wget` ohne `--https-only` | so gelassen: BusyBox-`wget` (Alpine) kennt die Option nicht; die URLs kommen aus der `https`-URL des Servers, die Signaturen decken die Binaries |
| 13 | Hinweis | pnpm im Server-Image nur per Version, ohne Hash | offen (nach v1.0) |
| 14 | Hinweis | Veraltete Doku (Einrichtung, T51, T71, Auslöser in KONZEPT §21), `version.txt` nicht im Gate | behoben |

Ohne Befund geprüft:

- **Schlüssel nur in den Jobs der Environment:** nur in `release` (Tags `v*`, Freigabe durch den Product Owner), nur
  `contents: read`. Die Schlüssel liegen unter `umask 077`, gelöscht mit `if: always()`, und werden gegen die
  committeten öffentlichen Schlüssel geprüft.
- **Übergabe zwischen den Jobs:** `release-artifacts.sh` versiegelt jede Übergabe und lehnt geänderte, fehlende und
  zusätzliche Dateien, Links und `..` ab.
- **Workflows:** alle Actions per SHA außer den SLSA-Generatoren, `persist-credentials: false`, `permissions: {}`
  oben, kein `${{ }}` in `run:`, kein `pull_request_target`.
- **Gate:** Tag, Version, Manifest, `main`, Release-PR, Abschnitt Upgrade.
- **minisign:** Ed25519 mit Datei und Version im Trusted Comment; das prüfen `install.sh`, der Helper (Schlüssel
  einkompiliert, nie vom Server) und `verify-release.sh`.
- **Veröffentlichtes bleibt:** ein veröffentlichtes Release oder Image wird nie ersetzt.
- **Werkzeuge:** gepinnt per Version und Prüfsumme oder Digest.

Offen, weil nur lesend nicht prüfbar:

- Die Rechte der installierten Apps (Renovate): Mit `contents` und `workflows` könnten sie Befund 1 auslösen; seit
  `sign-digest` ohne Folge für die Images.
- 2FA und Tokens des Kontos.
- Die Rechte am Paket auf GHCR.

**Folge für Admins:** Releases vor dieser Änderung (bis `1.0.0-rc.8`) haben keine signierte Digest-Datei; die neuen
`use-release.sh` und `verify-release.sh` lehnen sie ab. Ihre eigenen Skripte vom jeweiligen Tag prüfen sie weiter.
