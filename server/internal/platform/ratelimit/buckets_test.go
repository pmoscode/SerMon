package ratelimit_test

import (
	"testing"
	"time"

	"github.com/pmoscode/SerMon/server/internal/platform/ratelimit"
)

func TestBuckets_AllowTheBurstThenTheRate(t *testing.T) {
	c := &clock{now: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	b := ratelimit.NewBuckets(10, 5, c.Now)

	for i := range 5 {
		if !b.Allow("s1") {
			t.Fatalf("request %d of the burst must be allowed", i+1)
		}
	}
	if b.Allow("s1") {
		t.Fatal("beyond the burst: must be denied")
	}
	if !b.Allow("s2") {
		t.Error("other keys have their own bucket")
	}

	c.now = c.now.Add(250 * time.Millisecond) // 2.5 tokens at 10/s
	for i := range 2 {
		if !b.Allow("s1") {
			t.Fatalf("refilled token %d must be allowed", i+1)
		}
	}
	if b.Allow("s1") {
		t.Error("half a token is not a request")
	}

	c.now = c.now.Add(time.Hour)
	for i := range 5 {
		if !b.Allow("s1") {
			t.Fatalf("after a long pause the bucket holds the burst again, request %d", i+1)
		}
	}
	if b.Allow("s1") {
		t.Error("a pause never fills the bucket beyond the burst")
	}
}

func TestBuckets_DeniedRequestsCostNothing(t *testing.T) {
	c := &clock{now: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	b := ratelimit.NewBuckets(1, 1, c.Now)
	b.Allow("k")
	for range 100 {
		b.Allow("k")
	}

	c.now = c.now.Add(time.Second)
	if !b.Allow("k") {
		t.Error("hammering while denied must not delay the next token")
	}

	// Denied requests spread over the second must not count the refill twice.
	c.now = c.now.Add(500 * time.Millisecond)
	if b.Allow("k") {
		t.Fatal("half a token: denied")
	}
	c.now = c.now.Add(400 * time.Millisecond)
	if b.Allow("k") {
		t.Error("0.9 tokens after 0.9 s: denied")
	}
}

func TestBuckets_RefillStopsAtTheBurst(t *testing.T) {
	c := &clock{now: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	b := ratelimit.NewBuckets(10, 5, c.Now)
	b.Allow("k") // 4 left

	c.now = c.now.Add(200 * time.Millisecond) // 2 tokens more, but at most 5 in the bucket
	allowed := 0
	for b.Allow("k") {
		allowed++
	}
	if allowed != 5 {
		t.Errorf("allowed %d in a row, want 5 (the burst)", allowed)
	}
}

func TestBuckets_CountAnIPv6ClientPerSlash64(t *testing.T) {
	c := &clock{now: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	b := ratelimit.NewBuckets(1, 1, c.Now)

	if !b.Allow("2001:db8:1:2::1") {
		t.Fatal("first request must be allowed")
	}
	if b.Allow("2001:db8:1:2:ffff::9") {
		t.Error("another address of the same /64 shares the bucket")
	}
	if !b.Allow("2001:db8:1:3::1") {
		t.Error("another /64 has its own bucket")
	}
}

func TestBuckets_ForgetFullBuckets(t *testing.T) {
	c := &clock{now: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	b := ratelimit.NewBuckets(10, 20, c.Now)
	for _, k := range []string{"a", "b", "c"} {
		b.Allow(k)
	}
	if b.Len() != 3 {
		t.Fatalf("Len() = %d, want 3", b.Len())
	}

	// After 2 s every bucket is full again (20 tokens at 10/s): nothing to remember.
	c.now = c.now.Add(2 * time.Second)
	b.Allow("d")

	if b.Len() != 1 {
		t.Errorf("Len() = %d, want 1 (only d)", b.Len())
	}
}

func TestNewBuckets_PanicsOnNonPositiveValues(t *testing.T) {
	for _, tc := range []struct {
		rate  float64
		burst int
	}{{0, 1}, {1, 0}, {-1, 5}} {
		func() {
			defer func() {
				if recover() == nil {
					t.Errorf("NewBuckets(%v, %d) must panic", tc.rate, tc.burst)
				}
			}()
			ratelimit.NewBuckets(tc.rate, tc.burst, time.Now)
		}()
	}
}
