package webapi

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"strings"
)

// General request limit of the web API (pentest V1-12, B2): without it one session could keep
// the server busy with cheap requests (~1,300 per second in the pentest). The UI needs a few per
// second and bursts of a few dozen (a page with its charts), well below the budgets.
const (
	SessionRequestsPerSecond = 20
	SessionRequestBurst      = 200
	// Clients behind one address (an office behind NAT) share its budget.
	ClientRequestsPerSecond = 100
	ClientRequestBurst      = 1000
)

// LimitRequests rejects requests beyond the budget of their client IP (from ClientIP) or of their
// credential (session cookie or kiosk token) with resource_exhausted. Credentials only serve as
// keys here and are kept hashed; checking them is the authenticators' job.
func LimitRequests(sessions, clients RateLimiter) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// The credential first: requests it refuses take nothing from the address, so one
			// session beyond its budget leaves the others behind the same address alone.
			allowed := true
			if key := credentialKey(r); key != "" {
				allowed = sessions.Allow(key)
			}
			allowed = allowed && clients.Allow(ClientIPFrom(r.Context()))
			if !allowed {
				w.Header().Set("Retry-After", "1")
				writeConnectError(w, http.StatusTooManyRequests, "resource_exhausted", "too many requests, please slow down")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func credentialKey(r *http.Request) string {
	credential := ""
	if cookie, err := r.Cookie(SessionCookie); err == nil {
		credential = "s:" + cookie.Value
	} else if token, ok := strings.CutPrefix(r.Header.Get("Authorization"), KioskAuthorization); ok {
		credential = "k:" + token
	}
	if credential == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(credential))
	return hex.EncodeToString(sum[:16])
}
