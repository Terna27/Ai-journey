package middleware

import (
	"net"
	"net/http"
	"sync"
	"time"
)

// rateLimitEntry is one client's recent request timestamps.
type rateLimitEntry struct {
	requests []time.Time
}

// RateLimiter is a fixed-window in-memory rate limiter keyed by
// client IP.
//
// Scope and limits: this protects the auth email endpoints
// (register, resend-verification, forgot-password) from email
// bombing and credential stuffing. It is per-process: in a
// multi-instance deployment each instance keeps its own window,
// which multiplies the effective limit by the instance count —
// a shared store (e.g., Redis) is the deployment-level upgrade
// path.
type RateLimiter struct {
	mu sync.Mutex

	entries map[string]*rateLimitEntry

	max       int
	window    time.Duration
	lastSweep time.Time
}

// NewRateLimiter allows max requests per window per client IP.
func NewRateLimiter(
	max int,
	window time.Duration,
) *RateLimiter {
	return &RateLimiter{
		entries: map[string]*rateLimitEntry{},

		max:    max,
		window: window,

		lastSweep: time.Now(),
	}
}

// Allow records one request for the client IP and reports
// whether it fits in the window.
func (l *RateLimiter) Allow(
	clientIP string,
) bool {
	now := time.Now()

	l.mu.Lock()
	defer l.mu.Unlock()

	// Periodic sweep so idle clients do not accumulate in
	// memory forever.
	if now.Sub(l.lastSweep) > l.window {
		for ip, entry := range l.entries {
			if len(entry.requests) == 0 ||
				now.Sub(entry.requests[len(entry.requests)-1]) > l.window {
				delete(l.entries, ip)
			}
		}

		l.lastSweep = now
	}

	entry, ok := l.entries[clientIP]

	if !ok {
		entry = &rateLimitEntry{}
		l.entries[clientIP] = entry
	}

	// Drop timestamps outside the current window.
	fresh := entry.requests[:0]

	for _, at := range entry.requests {
		if now.Sub(at) <= l.window {
			fresh = append(fresh, at)
		}
	}

	if len(fresh) >= l.max {
		entry.requests = fresh
		return false
	}

	entry.requests = append(fresh, now)

	return true
}

// RateLimit returns middleware that rejects requests from a
// client IP once it exceeds the limiter's budget. The client IP
// is derived from the remote address; proxies in front of the
// server should be handled at the deployment layer (the Go
// net/http server does not trust X-Forwarded-For by default,
// which prevents header spoofing).
func RateLimit(
	limiter *RateLimiter,
	next http.Handler,
) http.Handler {
	return http.HandlerFunc(
		func(
			w http.ResponseWriter,
			r *http.Request,
		) {
			clientIP, _, err := net.SplitHostPort(
				r.RemoteAddr,
			)

			if err != nil {
				clientIP = r.RemoteAddr
			}

			if !limiter.Allow(clientIP) {
				w.Header().Set(
					"Retry-After",
					"60",
				)

				writeAuthError(
					w,
					http.StatusTooManyRequests,
					"RATE_LIMITED",
					"too many requests; please try again later",
				)
				return
			}

			next.ServeHTTP(w, r)
		},
	)
}
