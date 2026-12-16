package schedule_test

import (
	"errors"
	"testing"
	"time"

	"github.com/pmoscode/SerMon/server/internal/domain/schedule"
)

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

// Sunday 03:00 for 2 h in Berlin, like the update policies' window (KONZEPT §14.2).
func sundayNight() schedule.Schedule {
	return schedule.Schedule{Days: []time.Weekday{time.Sunday}, Start: 3 * time.Hour, Duration: 2 * time.Hour, TimeZone: "Europe/Berlin"}
}

func TestSchedule_ActiveInItsTimeZone(t *testing.T) {
	s := sundayNight()
	for at, active := range map[string]bool{
		"2026-11-22 02:59": false, // Sunday
		"2026-11-22 03:00": true,
		"2026-11-22 04:59": true,
		"2026-11-22 05:00": false,
		"2026-11-21 03:30": false, // Saturday
		"2026-11-29 03:30": true,  // next Sunday
	} {
		if got := s.Active(berlin(t, at)); got != active {
			t.Errorf("%s: %v, want %v", at, got, active)
		}
	}
	// The same instant in UTC: 02:30 UTC is 03:30 in Berlin (winter time).
	if !s.Active(time.Date(2026, 11, 22, 2, 30, 0, 0, time.UTC)) {
		t.Error("UTC instant inside the window")
	}
}

func TestSchedule_AcrossMidnightAndDaylightSaving(t *testing.T) {
	late := schedule.Schedule{Days: []time.Weekday{time.Saturday}, Start: 23 * time.Hour, Duration: 3 * time.Hour, TimeZone: "Europe/Berlin"}
	for at, active := range map[string]bool{
		"2026-11-21 23:30": true,  // Saturday
		"2026-11-22 01:59": true,  // Sunday morning, still Saturday's window
		"2026-11-22 02:00": false, // over
		"2026-11-22 23:30": false, // Sunday is not a window day
	} {
		if got := late.Active(berlin(t, at)); got != active {
			t.Errorf("%s: %v, want %v", at, got, active)
		}
	}
	// 29 March 2026: clocks jump from 02:00 to 03:00 in Berlin; the window still starts at 03:00
	// local time and lasts 2 h.
	s := sundayNight()
	if !s.Active(berlin(t, "2026-03-29 03:00")) || !s.Active(berlin(t, "2026-03-29 04:59")) || s.Active(berlin(t, "2026-03-29 05:00")) {
		t.Error("window on the day of the change to summer time")
	}
}

func TestSchedule_Validate(t *testing.T) {
	if err := sundayNight().Validate(); err != nil {
		t.Fatal(err)
	}
	for name, change := range map[string]func(*schedule.Schedule){
		"no day":         func(s *schedule.Schedule) { s.Days = nil },
		"day twice":      func(s *schedule.Schedule) { s.Days = []time.Weekday{time.Monday, time.Monday} },
		"unknown day":    func(s *schedule.Schedule) { s.Days = []time.Weekday{7} },
		"start too late": func(s *schedule.Schedule) { s.Start = 24 * time.Hour },
		"odd start":      func(s *schedule.Schedule) { s.Start = 3*time.Hour + 30*time.Second },
		"too short":      func(s *schedule.Schedule) { s.Duration = 10 * time.Minute },
		"too long":       func(s *schedule.Schedule) { s.Duration = 25 * time.Hour },
		"odd duration":   func(s *schedule.Schedule) { s.Duration = time.Hour + time.Second },
		"unknown zone":   func(s *schedule.Schedule) { s.TimeZone = "Mars/Olympus" },
		"no zone":        func(s *schedule.Schedule) { s.TimeZone = "" },
		"local zone":     func(s *schedule.Schedule) { s.TimeZone = "Local" },
		"path as zone":   func(s *schedule.Schedule) { s.TimeZone = "../../etc/passwd" },
	} {
		s := sundayNight()
		change(&s)
		if err := s.Validate(); !errors.Is(err, schedule.ErrInvalidWindow) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestSchedule_CurrentAndNextAcrossDaylightSaving(t *testing.T) {
	berlin, _ := time.LoadLocation("Europe/Berlin")
	s := schedule.Schedule{Days: []time.Weekday{time.Sunday}, Start: 2*time.Hour + 30*time.Minute, Duration: 2 * time.Hour, TimeZone: "Europe/Berlin"}
	// 29 March 2026: the clocks go from 02:00 to 03:00; 02:30 doesn't exist and moves on to 03:30.
	start, end, ok := s.Current(time.Date(2026, 3, 29, 3, 45, 0, 0, berlin))
	if !ok || !start.Equal(time.Date(2026, 3, 29, 1, 30, 0, 0, time.UTC)) || end.Sub(start) != 2*time.Hour {
		t.Errorf("summer time: %v – %v, %v", start, end, ok)
	}
	if _, _, ok := s.Current(time.Date(2026, 3, 29, 5, 30, 0, 0, berlin)); ok {
		t.Error("after the window")
	}
	// An ordinary Sunday: 02:30 local is 00:30 UTC in summer.
	start, _, ok = s.Current(time.Date(2026, 4, 5, 2, 30, 0, 0, berlin))
	if !ok || !start.Equal(time.Date(2026, 4, 5, 0, 30, 0, 0, time.UTC)) {
		t.Errorf("summer: %v %v", start, ok)
	}
	// 25 October 2026: back to winter time; 02:30 local happens twice, the window begins at the
	// second (as time.Date picks it, in winter time) and lasts two hours of real time.
	start, end, ok = s.Current(time.Date(2026, 10, 25, 2, 0, 0, 0, time.UTC))
	if !ok || !start.Equal(time.Date(2026, 10, 25, 1, 30, 0, 0, time.UTC)) || !end.Equal(time.Date(2026, 10, 25, 3, 30, 0, 0, time.UTC)) {
		t.Errorf("winter time: %v – %v, %v", start, end, ok)
	}
	// Next: from a Monday, the coming Sunday; at the start itself, the one a week later.
	next, ok := s.Next(time.Date(2026, 4, 6, 12, 0, 0, 0, berlin))
	if !ok || !next.Equal(time.Date(2026, 4, 12, 0, 30, 0, 0, time.UTC)) {
		t.Errorf("next = %v, %v", next, ok)
	}
	if next, _ := s.Next(time.Date(2026, 4, 12, 0, 30, 0, 0, time.UTC)); !next.Equal(time.Date(2026, 4, 19, 0, 30, 0, 0, time.UTC)) {
		t.Errorf("next after a start = %v", next)
	}
	if _, ok := (schedule.Schedule{TimeZone: "Europe/Berlin"}).Next(time.Now()); ok {
		t.Error("a schedule without days has a next window")
	}
}

// The online windows of a backup server (ADR 0048): Monday to Friday 01:00 for 4 h, at the
// weekend 22:00 for 3 h (across midnight), in Berlin.
func backupWindows() schedule.Windows {
	return schedule.Windows{
		{Days: []time.Weekday{time.Monday, time.Tuesday, time.Wednesday, time.Thursday, time.Friday}, Start: time.Hour, Duration: 4 * time.Hour, TimeZone: "Europe/Berlin"},
		{Days: []time.Weekday{time.Saturday, time.Sunday}, Start: 22 * time.Hour, Duration: 3 * time.Hour, TimeZone: "Europe/Berlin"},
	}
}

func TestWindows_LastEnded(t *testing.T) {
	w := backupWindows()
	for at, want := range map[string][2]string{
		// Tuesday noon: Tuesday's window 01:00–05:00.
		"2026-11-24 12:00": {"2026-11-24 01:00", "2026-11-24 05:00"},
		// At the end itself the window has ended.
		"2026-11-24 05:00": {"2026-11-24 01:00", "2026-11-24 05:00"},
		// In Tuesday's window: Monday's.
		"2026-11-24 04:59": {"2026-11-23 01:00", "2026-11-23 05:00"},
		// Monday 03:00, in its window: Sunday's window across midnight, until Monday 01:00.
		"2026-11-23 03:00": {"2026-11-22 22:00", "2026-11-23 01:00"},
		// Sunday 23:00, in Sunday's window: Saturday's.
		"2026-11-22 23:00": {"2026-11-21 22:00", "2026-11-22 01:00"},
		// Saturday noon: Friday's.
		"2026-11-21 12:00": {"2026-11-20 01:00", "2026-11-20 05:00"},
	} {
		start, end, ok := w.LastEnded(berlin(t, at))
		if !ok || !start.Equal(berlin(t, want[0])) || !end.Equal(berlin(t, want[1])) {
			t.Errorf("%s: %v – %v (%v), want %s – %s", at, start, end, ok, want[0], want[1])
		}
	}
	// 29 March 2026, summer time from 02:00: the window of Monday 30 March still begins at 01:00
	// local time; the Sunday window 22:00 on the 29th ends at 01:00 on the 30th.
	start, end, ok := w.LastEnded(berlin(t, "2026-03-30 02:00"))
	if !ok || !start.Equal(berlin(t, "2026-03-29 22:00")) || !end.Equal(berlin(t, "2026-03-30 01:00")) {
		t.Errorf("summer time: %v – %v (%v)", start, end, ok)
	}
	if _, _, ok := (schedule.Windows{}).LastEnded(time.Now()); ok {
		t.Error("no windows, but a window ended")
	}
}

func TestWindows_ActiveAndNext(t *testing.T) {
	w := backupWindows()
	if !w.Active(berlin(t, "2026-11-23 00:30")) || !w.Active(berlin(t, "2026-11-23 01:30")) || w.Active(berlin(t, "2026-11-23 12:00")) {
		t.Error("active")
	}
	next, ok := w.Next(berlin(t, "2026-11-20 12:00")) // Friday noon: Saturday 22:00
	if !ok || !next.Equal(berlin(t, "2026-11-21 22:00")) {
		t.Errorf("next = %v, %v", next, ok)
	}
}

func TestWindows_Validate(t *testing.T) {
	if err := backupWindows().Validate(); err != nil {
		t.Fatal(err)
	}
	if err := (schedule.Windows{}).Validate(); err != nil {
		t.Errorf("no windows (a node that always runs): %v", err)
	}
	broken := backupWindows()
	broken[1].TimeZone = "Mars/Olympus"
	if err := broken.Validate(); !errors.Is(err, schedule.ErrInvalidWindow) {
		t.Errorf("a broken window: %v", err)
	}
	many := make(schedule.Windows, schedule.MaxOnlineWindows+1)
	for i := range many {
		many[i] = backupWindows()[0]
	}
	if err := many.Validate(); !errors.Is(err, schedule.ErrInvalidWindow) {
		t.Errorf("%d windows: %v", len(many), err)
	}
}

// The audit log shows windows as text.
func TestWindows_String(t *testing.T) {
	if got := backupWindows().String(); got != "mon,tue,wed,thu,fri 01:00+4h Europe/Berlin; sat,sun 22:00+3h Europe/Berlin" {
		t.Errorf("String = %q", got)
	}
	short := schedule.Windows{{Days: []time.Weekday{time.Sunday}, Start: 2*time.Hour + 30*time.Minute, Duration: 90 * time.Minute, TimeZone: "UTC"}}
	if got := short.String(); got != "sun 02:30+1h30m UTC" {
		t.Errorf("String = %q", got)
	}
	if got := (schedule.Windows{}).String(); got != "" {
		t.Errorf("no windows: %q", got)
	}
}
