package routing_test

import (
	"errors"
	"testing"
	"time"

	"github.com/pmoscode/SerMon/server/internal/app/routing"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

// Sunday 03:00 for 2 h in Berlin, like the update policies' window (KONZEPT §14.2).
func sundayNight() routing.Schedule {
	return routing.Schedule{Days: []time.Weekday{time.Sunday}, Start: 3 * time.Hour, Duration: 2 * time.Hour, TimeZone: "Europe/Berlin"}
}

func berlin(t *testing.T, s string) time.Time {
	t.Helper()
	loc, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		t.Fatal(err)
	}
	at, err := time.ParseInLocation("2006-01-02 15:04", s, loc)
	if err != nil {
		t.Fatal(err)
	}
	return at
}

func TestMaintenanceWindow_MutesRebootAndOfflineInItsGroups(t *testing.T) {
	w := routing.MaintenanceWindow{Name: "Patches", Enabled: true, Groups: []tenant.GroupID{groupA}, Schedule: sundayNight()}
	inside := berlin(t, "2026-11-22 03:30")
	for _, tc := range []struct {
		target routing.Target
		muted  bool
	}{
		{routing.Target{Rule: "system.node.offline", Group: groupA}, true},
		{routing.Target{Rule: "system.node.rebooted", Group: groupA}, true},
		{routing.Target{Rule: "system.node.window_missed", Group: groupA}, true}, // V1.1-02
		{routing.Target{Rule: "system.cpu.usage_high", Group: groupA}, false},
		{routing.Target{Rule: "system.node.offline", Group: groupB}, false},
	} {
		if got := w.Mutes(tc.target, inside); got != tc.muted {
			t.Errorf("%+v: %v", tc.target, got)
		}
	}
	if w.Mutes(routing.Target{Rule: "system.node.offline", Group: groupA}, berlin(t, "2026-11-22 05:30")) {
		t.Error("outside the window")
	}
	w.Enabled = false
	if w.Mutes(routing.Target{Rule: "system.node.offline", Group: groupA}, inside) {
		t.Error("a disabled window mutes")
	}
	all := routing.MaintenanceWindow{Name: "All", Enabled: true, Schedule: sundayNight()}
	if !all.Mutes(routing.Target{Rule: "system.node.offline", Group: groupB}, inside) {
		t.Error("a window without groups applies to all groups")
	}
	if err := (&routing.MaintenanceWindow{Name: " ", Schedule: sundayNight()}).Validate(); !errors.Is(err, routing.ErrInvalidWindow) {
		t.Errorf("window without a name: %v", err)
	}
}

// M4-13: the window a time lies in, and the next one, across the change to summer time.
