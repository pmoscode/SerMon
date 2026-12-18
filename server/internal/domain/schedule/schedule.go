// Package schedule holds weekly windows in a time zone (no I/O).
package schedule

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
)

// Limits of a window.
const (
	MinWindow = 15 * time.Minute
	MaxWindow = 24 * time.Hour
)

// ErrInvalidWindow means a schedule is malformed.
var ErrInvalidWindow = errors.New("invalid maintenance window")

func invalidWindow(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalidWindow, fmt.Sprintf(format, args...))
}

// Schedule is a weekly window in a time zone: maintenance windows, the window of an update policy
// (KONZEPT §14.2) and the online windows of a node (ADR 0048). It begins at Start (local time) on each of Days and lasts Duration.
type Schedule struct {
	Days     []time.Weekday
	Start    time.Duration // since midnight
	Duration time.Duration
	TimeZone string // IANA name, e.g. Europe/Berlin
}

// zoneName is an IANA name (letters, digits, _, +, - and /) or UTC; no relative paths.
var zoneName = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)*$`)

var zones sync.Map // name → *time.Location

func location(name string) (*time.Location, error) {
	if l, ok := zones.Load(name); ok {
		return l.(*time.Location), nil //nolint:forcetypeassert // only *time.Location is stored
	}
	if !zoneName.MatchString(name) || name == "Local" || len(name) > 64 {
		return nil, invalidWindow("time zone must be an IANA name such as Europe/Berlin")
	}
	l, err := time.LoadLocation(name)
	if err != nil {
		return nil, invalidWindow("unknown time zone")
	}
	zones.Store(name, l)
	return l, nil
}

// Validate checks the schedule.
func (s Schedule) Validate() error {
	if _, err := location(s.TimeZone); err != nil {
		return err
	}
	switch {
	case len(s.Days) == 0 || len(s.Days) > 7 || hasDuplicates(s.Days) || slices.ContainsFunc(s.Days, func(d time.Weekday) bool { return d < time.Sunday || d > time.Saturday }):
		return invalidWindow("a window needs 1 to 7 different weekdays")
	case s.Start < 0 || s.Start >= 24*time.Hour || s.Start%time.Minute != 0:
		return invalidWindow("the start is a time of day in minutes")
	case s.Duration < MinWindow || s.Duration > MaxWindow || s.Duration%time.Minute != 0:
		return invalidWindow("a window lasts %v to %v in minutes", MinWindow, MaxWindow)
	}
	return nil
}

// Active reports whether t lies in a window: one that began today or yesterday (local time).
func (s Schedule) Active(t time.Time) bool {
	_, _, ok := s.Current(t)
	return ok
}

// Current returns the window t lies in, the one that began latest if two overlap: its start and
// end. The start is the local time of day on the day of the window; on the day the clocks go
// forward a start in the gap moves on by the gap (time.Date), and the window lasts Duration of
// real time.
func (s Schedule) Current(t time.Time) (start, end time.Time, ok bool) {
	loc, err := location(s.TimeZone)
	if err != nil {
		return time.Time{}, time.Time{}, false
	}
	local := t.In(loc)
	for back := range 2 {
		day := time.Date(local.Year(), local.Month(), local.Day()-back, 0, 0, 0, 0, loc)
		if !slices.Contains(s.Days, day.Weekday()) {
			continue
		}
		minutes := int(s.Start / time.Minute)
		start := time.Date(day.Year(), day.Month(), day.Day(), minutes/60, minutes%60, 0, 0, loc)
		if !t.Before(start) && t.Before(start.Add(s.Duration)) {
			return start, start.Add(s.Duration), true
		}
	}
	return time.Time{}, time.Time{}, false
}

// Next returns the start of the next window that begins after t (within two weeks).
func (s Schedule) Next(t time.Time) (time.Time, bool) {
	loc, err := location(s.TimeZone)
	if err != nil || len(s.Days) == 0 {
		return time.Time{}, false
	}
	local := t.In(loc)
	minutes := int(s.Start / time.Minute)
	for ahead := range 15 {
		day := time.Date(local.Year(), local.Month(), local.Day()+ahead, minutes/60, minutes%60, 0, 0, loc)
		if slices.Contains(s.Days, day.Weekday()) && day.After(t) {
			return day, true
		}
	}
	return time.Time{}, false
}

func hasDuplicates[T comparable](values []T) bool {
	seen := make(map[T]bool, len(values))
	for _, v := range values {
		if seen[v] {
			return true
		}
		seen[v] = true
	}
	return false
}

// lookBack is how many days LastEnded looks back: a week and the day of a window across midnight.
const lookBack = 8

// LastEnded returns the window that ended last at or before t (within eight days): its start and
// end.
func (s Schedule) LastEnded(t time.Time) (start, end time.Time, ok bool) {
	loc, err := location(s.TimeZone)
	if err != nil {
		return time.Time{}, time.Time{}, false
	}
	local := t.In(loc)
	minutes := int(s.Start / time.Minute)
	for back := range lookBack + 1 {
		day := time.Date(local.Year(), local.Month(), local.Day()-back, minutes/60, minutes%60, 0, 0, loc)
		if !slices.Contains(s.Days, day.Weekday()) {
			continue
		}
		if e := day.Add(s.Duration); !e.After(t) {
			// Going back, the first window that has ended is the last one: windows of one schedule
			// don't overlap (at most 24 h, one start a day).
			return day, e, true
		}
	}
	return time.Time{}, time.Time{}, false
}

// MaxOnlineWindows is the most windows of a node (ADR 0048).
const MaxOnlineWindows = 14

// Windows are the online windows of a node (ADR 0048): it comes online in each of them. None
// means it always runs.
type Windows []Schedule

// Validate checks every window and their number.
func (w Windows) Validate() error {
	if len(w) > MaxOnlineWindows {
		return fmt.Errorf("%w: at most %d windows", ErrInvalidWindow, MaxOnlineWindows)
	}
	for i, s := range w {
		if err := s.Validate(); err != nil {
			return fmt.Errorf("window %d: %w", i+1, err)
		}
	}
	return nil
}

// Active reports whether t lies in one of the windows.
func (w Windows) Active(t time.Time) bool {
	return slices.ContainsFunc(w, func(s Schedule) bool { return s.Active(t) })
}

// LastEnded returns the window of all that ended last at or before t: its start and end.
func (w Windows) LastEnded(t time.Time) (start, end time.Time, ok bool) {
	for _, s := range w {
		if st, e, found := s.LastEnded(t); found && (!ok || e.After(end)) {
			start, end, ok = st, e, true
		}
	}
	return start, end, ok
}

// Next returns the earliest start of a window after t.
func (w Windows) Next(t time.Time) (next time.Time, ok bool) {
	for _, s := range w {
		if n, found := s.Next(t); found && (!ok || n.Before(next)) {
			next, ok = n, true
		}
	}
	return next, ok
}

var dayNames = [...]string{"sun", "mon", "tue", "wed", "thu", "fri", "sat"}

// String is the schedule as text, e.g. "mon,tue 01:00+4h Europe/Berlin".
func (s Schedule) String() string {
	days := make([]string, len(s.Days))
	for i, d := range s.Days {
		if d >= time.Sunday && d <= time.Saturday {
			days[i] = dayNames[d]
		}
	}
	minutes := int(s.Start / time.Minute)
	length := fmt.Sprintf("%dh", int(s.Duration/time.Hour))
	if m := int(s.Duration % time.Hour / time.Minute); m != 0 {
		length += fmt.Sprintf("%dm", m)
	}
	return fmt.Sprintf("%s %02d:%02d+%s %s", strings.Join(days, ","), minutes/60, minutes%60, length, s.TimeZone)
}

// String lists the windows, separated by "; " (empty for none).
func (w Windows) String() string {
	parts := make([]string, len(w))
	for i, s := range w {
		parts[i] = s.String()
	}
	return strings.Join(parts, "; ")
}
