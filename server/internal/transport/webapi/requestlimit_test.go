package webapi_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/pmoscode/SerMon/server/internal/platform/ratelimit"
	"github.com/pmoscode/SerMon/server/internal/transport/webapi"
)

type limitClock struct{ now time.Time }

func (c *limitClock) Now() time.Time { return c.now }

func limited(sessionBurst, clientBurst int) http.Handler {
	c := &limitClock{now: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	limit := webapi.LimitRequests(ratelimit.NewBuckets(1, sessionBurst, c.Now), ratelimit.NewBuckets(1, clientBurst, c.Now))
	return webapi.ClientIP(nil)(limit(ok()))
}

func call(h http.Handler, remote, cookie, authorization string) *httptest.ResponseRecorder {
	headers := map[string]string{}
	if cookie != "" {
		headers["Cookie"] = webapi.SessionCookie + "=" + cookie
	}
	if authorization != "" {
		headers["Authorization"] = authorization
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, request(http.MethodPost, "", remote, headers))
	return rec
}

func TestLimitRequests_PerSessionWhereverItComesFrom(t *testing.T) {
	h := limited(2, 100)

	for _, remote := range []string{"198.51.100.1:1", "198.51.100.2:1"} {
		if rec := call(h, remote, "token-a", ""); rec.Code != http.StatusOK {
			t.Fatalf("request from %s: status %d, want 200", remote, rec.Code)
		}
	}
	rec := call(h, "198.51.100.3:1", "token-a", "")
	if rec.Code != http.StatusTooManyRequests || !strings.Contains(rec.Body.String(), `"code":"resource_exhausted"`) {
		t.Fatalf("3rd request of the session: %d %s, want 429 resource_exhausted", rec.Code, rec.Body)
	}
	if rec.Header().Get("Retry-After") == "" {
		t.Error("a denied request tells when to retry")
	}
	if rec := call(h, "198.51.100.3:1", "token-b", ""); rec.Code != http.StatusOK {
		t.Errorf("another session has its own budget: status %d", rec.Code)
	}
}

func TestLimitRequests_PerClientAcrossSessions(t *testing.T) {
	h := limited(100, 3)

	for _, token := range []string{"t1", "t2", "t3"} {
		if rec := call(h, "198.51.100.1:1", token, ""); rec.Code != http.StatusOK {
			t.Fatalf("session %s: status %d, want 200", token, rec.Code)
		}
	}
	if rec := call(h, "198.51.100.1:1", "t4", ""); rec.Code != http.StatusTooManyRequests {
		t.Errorf("a 4th session of the same client: status %d, want 429", rec.Code)
	}
	if rec := call(h, "198.51.100.1:1", "", ""); rec.Code != http.StatusTooManyRequests {
		t.Errorf("without a session the client's budget applies, too: status %d", rec.Code)
	}
	if rec := call(h, "198.51.100.2:1", "t4", ""); rec.Code != http.StatusOK {
		t.Errorf("another client: status %d, want 200", rec.Code)
	}
}

func TestLimitRequests_CountsAKioskTokenLikeASession(t *testing.T) {
	h := limited(1, 100)

	if rec := call(h, "198.51.100.1:1", "", "Kiosk smk_a"); rec.Code != http.StatusOK {
		t.Fatalf("first display request: status %d", rec.Code)
	}
	if rec := call(h, "198.51.100.2:1", "", "Kiosk smk_a"); rec.Code != http.StatusTooManyRequests {
		t.Errorf("the same token from elsewhere: status %d, want 429", rec.Code)
	}
	if rec := call(h, "198.51.100.2:1", "", "Kiosk smk_b"); rec.Code != http.StatusOK {
		t.Errorf("another token: status %d, want 200", rec.Code)
	}
}

// Retest of the pentest (V1-32): a session beyond its budget must not use up the budget of its
// address – others behind the same address (an office behind NAT) would be refused with it.
func TestLimitRequests_ARefusedSessionLeavesTheClientBudget(t *testing.T) {
	h := limited(2, 5)

	for range 50 {
		call(h, "198.51.100.1:1", "runaway", "")
	}
	for i := range 3 {
		if rec := call(h, "198.51.100.1:1", "colleague", ""); rec.Code != http.StatusOK && i < 2 {
			t.Fatalf("request %d of another session at the same address: status %d", i+1, rec.Code)
		}
	}
}
