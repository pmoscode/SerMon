package routing

import (
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/pmoscode/SerMon/server/internal/domain/alert"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/schedule"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

// WindowID identifies a maintenance window.
type WindowID uuid.UUID

// String returns the UUID.
func (id WindowID) String() string { return uuid.UUID(id).String() }

// MaintenanceRules are muted during maintenance: the reboots and outages it causes, also a missed
// online window (ADR 0048).
var MaintenanceRules = []alert.RuleID{"system.node.offline", "system.node.rebooted", "system.node.window_missed"}

// Limits of a maintenance window (those of every schedule).
const (
	MinWindow  = schedule.MinWindow
	MaxWindow  = schedule.MaxWindow
	MaxWindows = 50
)

// ErrInvalidWindow means a maintenance window or a schedule is malformed.
var ErrInvalidWindow = schedule.ErrInvalidWindow

func invalidWindow(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalidWindow, fmt.Sprintf(format, args...))
}

// Schedule is a weekly window in a time zone (domain/schedule).
type Schedule = schedule.Schedule

// MaintenanceWindow mutes the reboot and offline alerts of its groups (all groups if none)
// while its schedule is active.
type MaintenanceWindow struct {
	ID        WindowID
	Name      string
	Enabled   bool
	Groups    []tenant.GroupID
	Schedule  Schedule
	CreatedAt time.Time
	UpdatedAt time.Time
	CreatedBy identity.UserID
}

// Validate checks the window on its own; whether its groups exist is the service's business.
func (w *MaintenanceWindow) Validate() error {
	w.Name = strings.TrimSpace(w.Name)
	switch {
	case w.Name == "" || utf8.RuneCountInString(w.Name) > maxName || strings.IndexFunc(w.Name, unicode.IsControl) >= 0:
		return invalidWindow("the name needs 1 to %d characters without control characters", maxName)
	case len(w.Groups) > MaxMatchValues || hasDuplicates(w.Groups):
		return invalidWindow("at most %d different groups", MaxMatchValues)
	}
	return w.Schedule.Validate()
}

// Mutes reports whether the window mutes the target at t.
func (w MaintenanceWindow) Mutes(target Target, t time.Time) bool {
	return w.Enabled && slices.Contains(MaintenanceRules, target.Rule) &&
		(len(w.Groups) == 0 || slices.Contains(w.Groups, target.Group)) && w.Schedule.Active(t)
}
