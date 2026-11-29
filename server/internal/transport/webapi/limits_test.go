package webapi_test

import (
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"connectrpc.com/connect"

	agentv1 "github.com/pmoscode/SerMon/server/internal/gen/sermon/agent/v1"
	"github.com/pmoscode/SerMon/server/internal/gen/sermon/agent/v1/agentv1connect"
	webv1 "github.com/pmoscode/SerMon/server/internal/gen/sermon/web/v1"
	"github.com/pmoscode/SerMon/server/internal/gen/sermon/web/v1/webv1connect"
	"github.com/pmoscode/SerMon/server/internal/transport/webapi"
)

func limitedServer(t *testing.T) (*http.Client, string) {
	t.Helper()
	mux := http.NewServeMux()
	webapi.Mount(mux, webapi.Config{AllowedOrigins: []string{"https://ui.example"}}, webapi.Handlers{
		Auth: webapi.NewAuthHandler(nil, nil, nil, nil, slog.New(slog.DiscardHandler)),
	})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	hc := srv.Client()
	hc.Transport = originTransport{next: http.DefaultTransport, origin: "https://ui.example"}
	return hc, srv.URL
}

// Anonymous endpoints must not decode arbitrarily large (or highly compressed) messages: a small
// gzip body could otherwise expand to gigabytes before any validation or rate limit runs.
func TestMount_LimitsTheMessageSize(t *testing.T) {
	hc, url := limitedServer(t)
	ctx := context.Background()
	huge := strings.Repeat("a", webapi.MaxRequestBytes+1)

	for name, opts := range map[string][]connect.ClientOption{
		"plain": nil,
		"gzip":  {connect.WithSendGzip()},
	} {
		auth := webv1connect.NewAuthServiceClient(hc, url, opts...)
		_, err := auth.Login(ctx, connect.NewRequest(&webv1.LoginRequest{Email: "a@example.org", Password: huge}))
		if connect.CodeOf(err) != connect.CodeResourceExhausted {
			t.Errorf("%s: Login with %d bytes = %v, want RESOURCE_EXHAUSTED", name, len(huge), err)
		}
		enroll := agentv1connect.NewEnrollmentServiceClient(hc, url, opts...)
		_, err = enroll.Enroll(ctx, connect.NewRequest(&agentv1.EnrollRequest{Token: huge}))
		if connect.CodeOf(err) != connect.CodeResourceExhausted {
			t.Errorf("%s: Enroll with %d bytes = %v, want RESOURCE_EXHAUSTED", name, len(huge), err)
		}
	}

	// Normal requests still pass the limit (and then fail validation as before).
	auth := webv1connect.NewAuthServiceClient(hc, url)
	_, err := auth.Login(ctx, connect.NewRequest(&webv1.LoginRequest{Email: "a@example.org", Password: strings.Repeat("a", 2000)}))
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Errorf("Login with 2000 bytes = %v, want INVALID_ARGUMENT from validation", err)
	}
}

// Every route of the web API counts towards the general request limit; agents enrolling (the
// enrollment endpoint has its own limit) do not.
func TestMount_LimitsTheRequestsOfAClient(t *testing.T) {
	mux := http.NewServeMux()
	webapi.Mount(mux, webapi.Config{
		AllowedOrigins: []string{"https://ui.example"},
		RequestLimits:  &webapi.RequestLimits{Sessions: denyAfter(100), Clients: denyAfter(2)},
	}, webapi.Handlers{Auth: webapi.NewAuthHandler(nil, nil, nil, nil, slog.New(slog.DiscardHandler))})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	hc := srv.Client()
	hc.Transport = originTransport{next: http.DefaultTransport, origin: "https://ui.example"}
	ctx := context.Background()

	auth := webv1connect.NewAuthServiceClient(hc, srv.URL)
	for i := range 3 {
		_, err := auth.Login(ctx, connect.NewRequest(&webv1.LoginRequest{})) // fails validation unless limited
		if got := connect.CodeOf(err) == connect.CodeResourceExhausted; got != (i == 2) {
			t.Errorf("request %d: %v", i+1, err)
		}
	}
	enroll := agentv1connect.NewEnrollmentServiceClient(hc, srv.URL)
	_, err := enroll.Enroll(ctx, connect.NewRequest(&agentv1.EnrollRequest{}))
	if connect.CodeOf(err) == connect.CodeResourceExhausted {
		t.Errorf("enrollment counts towards the web API's limit: %v", err)
	}
}

type countingLimiter struct{ left int }

func denyAfter(n int) *countingLimiter { return &countingLimiter{left: n} }

func (c *countingLimiter) Allow(string) bool {
	c.left--
	return c.left >= 0
}
