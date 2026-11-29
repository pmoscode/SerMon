package ratelimit

import (
	"sync"
	"time"
)

// Buckets limits requests per key with a token bucket: up to burst at once, then rate per
// second. Unlike Limiter it keeps two numbers per key, so it suits high limits such as the
// general request limit of the web API (pentest V1-12, B2).
type Buckets struct {
	mu          sync.Mutex
	rate        float64
	burst       float64
	now         func() time.Time
	buckets     map[string]*bucket
	fill        time.Duration // an empty bucket is full again after this
	lastCleanup time.Time
}

type bucket struct {
	tokens float64
	at     time.Time
}

// NewBuckets creates Buckets. rate (per second) and burst must be positive.
func NewBuckets(rate float64, burst int, now func() time.Time) *Buckets {
	if rate <= 0 || burst <= 0 {
		panic("ratelimit: rate and burst must be positive")
	}
	return &Buckets{
		rate: rate, burst: float64(burst), now: now, buckets: map[string]*bucket{},
		fill: time.Duration(float64(burst) / rate * float64(time.Second)), lastCleanup: now(),
	}
}

// Allow takes a token from key's bucket and reports whether there was one. Denied requests
// take nothing, so hammering does not delay the next token.
func (b *Buckets) Allow(key string) bool {
	key = normalize(key)
	b.mu.Lock()
	defer b.mu.Unlock()

	now := b.now()
	if now.Sub(b.lastCleanup) >= b.fill {
		b.cleanup(now)
	}
	k, ok := b.buckets[key]
	if !ok {
		k = &bucket{tokens: b.burst, at: now}
		b.buckets[key] = k
	}
	k.tokens = b.tokensAt(k, now)
	k.at = now
	if k.tokens < 1 {
		return false
	}
	k.tokens--
	return true
}

// Len returns the number of tracked keys (for tests and metrics).
func (b *Buckets) Len() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	return len(b.buckets)
}

func (b *Buckets) tokensAt(k *bucket, now time.Time) float64 {
	return min(b.burst, k.tokens+now.Sub(k.at).Seconds()*b.rate)
}

// cleanup forgets the buckets that are full again: a new one starts full as well.
func (b *Buckets) cleanup(now time.Time) {
	for key, k := range b.buckets {
		if b.tokensAt(k, now) >= b.burst {
			delete(b.buckets, key)
		}
	}
	b.lastCleanup = now
}
