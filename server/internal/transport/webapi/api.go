package webapi

import (
	"net/http"
	"net/netip"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"

	"github.com/pmoscode/SerMon/server/internal/gen/sermon/agent/v1/agentv1connect"
	"github.com/pmoscode/SerMon/server/internal/gen/sermon/web/v1/webv1connect"
	"github.com/pmoscode/SerMon/server/internal/platform/ratelimit"
)

// Config configures the web API.
type Config struct {
	// AllowedOrigins are the exact origins (scheme://host[:port]) the UI is served from.
	AllowedOrigins []string
	// TrustedProxies may set X-Forwarded-For (e.g. the Caddy container network).
	TrustedProxies []netip.Prefix
	// RequestLimits overrides the general request limit (tests); nil means the defaults.
	RequestLimits *RequestLimits
}

// RequestLimits are the budgets of LimitRequests.
type RequestLimits struct {
	Sessions, Clients RateLimiter
}

// DefaultRequestLimits are the budgets of the server: SessionRequestsPerSecond and
// ClientRequestsPerSecond with their bursts.
func DefaultRequestLimits() *RequestLimits {
	return &RequestLimits{
		Sessions: ratelimit.NewBuckets(SessionRequestsPerSecond, SessionRequestBurst, time.Now),
		Clients:  ratelimit.NewBuckets(ClientRequestsPerSecond, ClientRequestBurst, time.Now),
	}
}

// Handlers are the web API services.
type Handlers struct {
	Auth         *AuthHandler
	System       *SystemHandler
	Access       *AccessHandler
	Setup        *SetupHandler
	Invitation   *InvitationHandler
	Organization *OrganizationHandler
	Enrollment   *EnrollmentTokenHandler
	Node         *NodeHandler
	AgentCA      *AgentCAHandler
	Metrics      *MetricsHandler
	Fleet        *FleetHandler
	Capacity     *CapacityHandler
	Heatmap      *HeatmapHandler
	// AgentEnrollment serves sermon.agent.v1.EnrollmentService for new agents (ADR 0009).
	AgentEnrollment *AgentEnrollmentHandler
	InstanceAudit   *InstanceAuditHandler
	TwoFactor       *TwoFactorHandler
	SecurityEvents  *SecurityEventHandler
	Updates         *UpdateHandler
	Anomalies       *AnomalyHandler
	UpdatePolicies  *UpdatePolicyHandler
	Notifications   *NotificationChannelHandler
	Policies        *NotificationPolicyHandler
	Silences        *AlertSilenceHandler
	Alerts          *AlertHandler
	Rules           *AlertRuleHandler
	Windows         *MaintenanceWindowHandler
	LogSettings     *LogSettingsHandler
	Modules         *ModuleHandler
	OIDCMappings    *OIDCMappingHandler
	Passkeys        *PasskeyHandler
	Logs            *LogHandler
	LiveView        *LiveViewHandler
	Dashboards      *DashboardHandler
	KioskTokens     *KioskTokenHandler
	// Account serves the own account (session only) and the superadmins' deletions (V1-17).
	Account *AccountHandler
	// Kiosk serves the displays (M5-26); KioskAuthenticator is its only authentication.
	Kiosk              *KioskHandler
	KioskAuthenticator *KioskAuthenticator
	Authenticator      *Authenticator // required for every service except AuthService
}

// MaxRequestBytes bounds every message of the web API and the enrollment endpoint, also after
// decompression: the largest regular requests (setup, invitations, a CSR with host facts) are a
// few KiB. Without it a small gzip body could expand to gigabytes before validation runs.
const MaxRequestBytes = 64 << 10

// Mount registers the web API on mux: protovalidate on every request, security headers, origin
// check, client IP resolution and the general request limit; every service except AuthService
// requires a session.
func Mount(mux *http.ServeMux, cfg Config, h Handlers) {
	limits := cfg.RequestLimits
	if limits == nil {
		limits = DefaultRequestLimits()
	}
	requests := LimitRequests(limits.Sessions, limits.Clients)
	mount := func(path string, handler http.Handler) {
		mux.Handle(path, ClientIP(cfg.TrustedProxies)(requests(RequireOrigin(cfg.AllowedOrigins)(APIHeaders(limitBody(handler))))))
	}
	validation := validate.NewInterceptor()
	limit := connect.WithReadMaxBytes(MaxRequestBytes)
	anonymous := connect.WithOptions(limit, connect.WithInterceptors(validation))
	// Authentication runs before validation: anonymous callers learn nothing about request rules.
	authenticated := connect.WithOptions(limit, connect.WithInterceptors(h.Authenticator, validation))

	mount(webv1connect.NewAuthServiceHandler(h.Auth, anonymous))
	mount(webv1connect.NewSetupServiceHandler(h.Setup, anonymous))
	mount(webv1connect.NewInvitationServiceHandler(h.Invitation, anonymous))
	mount(webv1connect.NewSystemServiceHandler(h.System, authenticated))
	mount(webv1connect.NewAccessServiceHandler(h.Access, authenticated))
	mount(webv1connect.NewOrganizationServiceHandler(h.Organization, authenticated))
	mount(webv1connect.NewEnrollmentTokenServiceHandler(h.Enrollment, authenticated))
	mount(webv1connect.NewNodeServiceHandler(h.Node, authenticated))
	mount(webv1connect.NewAgentCAServiceHandler(h.AgentCA, authenticated))
	mount(webv1connect.NewFleetServiceHandler(h.Fleet, authenticated))
	mount(webv1connect.NewCapacityServiceHandler(h.Capacity, authenticated))
	mount(webv1connect.NewHeatmapServiceHandler(h.Heatmap, authenticated))
	mount(webv1connect.NewInstanceAuditServiceHandler(h.InstanceAudit, authenticated))
	mount(webv1connect.NewSecurityEventServiceHandler(h.SecurityEvents, authenticated))
	mount(webv1connect.NewUpdateServiceHandler(h.Updates, authenticated))
	mount(webv1connect.NewAnomalyServiceHandler(h.Anomalies, authenticated))
	mount(webv1connect.NewUpdatePolicyServiceHandler(h.UpdatePolicies, authenticated))
	mount(webv1connect.NewSecurityPolicyServiceHandler(h.TwoFactor, authenticated))
	mount(webv1connect.NewLogSettingsServiceHandler(h.LogSettings, authenticated))
	mount(webv1connect.NewModuleServiceHandler(h.Modules, authenticated))
	mount(webv1connect.NewOidcMappingServiceHandler(h.OIDCMappings, authenticated))
	mount(webv1connect.NewNotificationChannelServiceHandler(h.Notifications, authenticated))
	mount(webv1connect.NewNotificationPolicyServiceHandler(h.Policies, authenticated))
	mount(webv1connect.NewAlertSilenceServiceHandler(h.Silences, authenticated))
	mount(webv1connect.NewAlertServiceHandler(h.Alerts, authenticated))
	mount(webv1connect.NewAlertRuleServiceHandler(h.Rules, authenticated))
	mount(webv1connect.NewMaintenanceWindowServiceHandler(h.Windows, authenticated))
	mount(webv1connect.NewDashboardServiceHandler(h.Dashboards, authenticated))
	mount(webv1connect.NewKioskTokenServiceHandler(h.KioskTokens, authenticated))
	if h.KioskAuthenticator != nil {
		// A display has a token, no session: its own interceptor, never the Authenticator (M5-26).
		mount(webv1connect.NewKioskServiceHandler(h.Kiosk, connect.WithOptions(limit, connect.WithInterceptors(h.KioskAuthenticator, validation))))
	}
	if h.Authenticator != nil {
		// The user's own second factor must be manageable while the organization waits for it.
		mount(webv1connect.NewTwoFactorServiceHandler(h.TwoFactor, connect.WithOptions(limit, connect.WithInterceptors(h.Authenticator.SessionOnly(), validation))))
		// Passkeys are second factors too (M3-23).
		mount(webv1connect.NewPasskeyServiceHandler(h.Passkeys, connect.WithOptions(limit, connect.WithInterceptors(h.Authenticator.SessionOnly(), validation))))
		if h.Account != nil {
			// The own account, also for superadmins without organization (V1-17).
			mount(webv1connect.NewAccountServiceHandler(h.Account, connect.WithOptions(limit, connect.WithInterceptors(h.Authenticator.SessionOnly(), validation))))
			mount(webv1connect.NewAccountAdminServiceHandler(h.Account, authenticated))
		}
	}
	path, handler := webv1connect.NewMetricsServiceHandler(h.Metrics, authenticated)
	mount(path, streamingDeadline(handler))
	path, handler = webv1connect.NewLogServiceHandler(h.Logs, authenticated)
	mount(path, streamingDeadline(handler))
	path, handler = webv1connect.NewLiveViewServiceHandler(h.LiveView, authenticated)
	mount(path, streamingDeadline(handler))

	// The OIDC provider sends the browser back with a top-level GET: no Origin to check, the flow
	// is bound to the browser by its cookie (M3-20).
	if h.Auth != nil {
		mux.Handle(OIDCCallbackPath, ClientIP(cfg.TrustedProxies)(requests(h.Auth.OIDCCallback())))
	}

	// Agents send neither Origin nor cookies: no origin check (CSRF needs cookies), the
	// enrollment token is the credential (ADR 0009).
	path, handler = agentv1connect.NewEnrollmentServiceHandler(h.AgentEnrollment, anonymous)
	mux.Handle(path, ClientIP(cfg.TrustedProxies)(APIHeaders(limitBody(handler))))
}

// limitBody also bounds the (possibly compressed) request body; the web API has only unary calls
// and server streams with a single request message.
func limitBody(next http.Handler) http.Handler {
	return http.MaxBytesHandler(next, MaxRequestBytes+1024)
}
