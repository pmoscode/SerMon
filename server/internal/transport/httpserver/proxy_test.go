package httpserver

import (
	"os"
	"path/filepath"
	"regexp"
	"testing"
	"time"
)

// The reverse proxy in front of the server must give up an idle upstream connection before the
// server closes it (idleTimeout). Otherwise both close it at the same moment: the proxy sends a
// request on a connection the server just closed and answers it with 502 – for POST, every
// Connect call of the UI, it does not retry (found in the demo, V1-27).
func TestCaddyfiles_KeepIdleConnectionsShorterThanTheServer(t *testing.T) {
	keepalive := regexp.MustCompile(`(?m)^\s*keepalive\s+(\S+)\s*$`)
	for _, path := range []string{"deploy/compose/Caddyfile", "deploy/e2e/Caddyfile"} {
		raw, err := os.ReadFile(filepath.Join("..", "..", "..", "..", filepath.FromSlash(path)))
		if err != nil {
			t.Fatal(err)
		}
		m := keepalive.FindStringSubmatch(string(raw))
		if m == nil {
			t.Errorf("%s: reverse_proxy without `keepalive` (Caddy keeps idle connections 2m, as long as the server)", path)
			continue
		}
		d, err := time.ParseDuration(m[1])
		if err != nil {
			t.Fatalf("%s: keepalive %q: %v", path, m[1], err)
		}
		if d <= 0 || d > idleTimeout-30*time.Second {
			t.Errorf("%s: keepalive %s must be at least 30s shorter than the server's idle timeout %s", path, d, idleTimeout)
		}
	}
}
