package repository

import (
	"errors"
	"strings"
	"testing"
)

func TestValidateTestDatabaseURL(t *testing.T) {
	tests := []struct {
		name          string
		url           string
		expectSuccess bool
		expectedErr   error
	}{
		{
			name:          "Localhost with a valid test database name: accepted",
			url:           "postgres://testuser:secretpass@localhost:5432/salemx_test?sslmode=disable",
			expectSuccess: true,
		},
		{
			name:          "127.0.0.1 with a valid test database name: accepted",
			url:           "postgresql://postgres:pass@127.0.0.1:5432/app_test?sslmode=disable",
			expectSuccess: true,
		},
		{
			name:          "IPv6 loopback with a valid test database name: accepted",
			url:           "postgresql://postgres:pass@[::1]:5432/unit_test?sslmode=disable",
			expectSuccess: true,
		},
		{
			name:          "Unix socket with a valid test database name: accepted",
			url:           "postgresql://postgres@/salemx_test?host=/var/run/postgresql",
			expectSuccess: true,
		},
		{
			name:          "Hosted Neon hostname: rejected",
			url:           "postgresql://neondb_owner:npg_secret@ep-steep-dawn-axnxbycx.c-4.us-east-2.aws.neon.tech/neondb?sslmode=require",
			expectSuccess: false,
			expectedErr:   ErrCloudProviderRejected,
		},
		{
			name:          "Hosted Neon pooler hostname: rejected",
			url:           "postgresql://neondb_owner:npg_secret@ep-steep-dawn-axnxbycx-pooler.c-4.us-east-2.aws.neon.tech/neondb?sslmode=require",
			expectSuccess: false,
			expectedErr:   ErrCloudProviderRejected,
		},
		{
			name:          "Public IP: rejected",
			url:           "postgres://user:secret@93.184.216.34:5432/salemx_test",
			expectSuccess: false,
			expectedErr:   ErrNonLocalDatabaseHost,
		},
		{
			name:          "Private non-loopback IP: rejected",
			url:           "postgres://user:secret@192.168.1.100:5432/salemx_test",
			expectSuccess: false,
			expectedErr:   ErrNonLocalDatabaseHost,
		},
		{
			name:          "Localhost with a non-test database name: rejected",
			url:           "postgres://postgres:pass@localhost:5432/production_salemx",
			expectSuccess: false,
			expectedErr:   ErrNonTestDatabaseName,
		},
		{
			name:          "Hosted hostname with a _test database name: rejected",
			url:           "postgresql://neondb_owner:secret@ep-steep-dawn-axnxbycx.c-4.us-east-2.aws.neon.tech/salemx_test?sslmode=require",
			expectSuccess: false,
			expectedErr:   ErrCloudProviderRejected,
		},
		{
			name:          "AWS RDS hosted hostname with _test database name: rejected",
			url:           "postgres://admin:secret@prod-db.xyz.us-east-1.rds.amazonaws.com:5432/salemx_test",
			expectSuccess: false,
			expectedErr:   ErrCloudProviderRejected,
		},
		{
			name:          "Arbitrary remote hostname with _test database name: rejected",
			url:           "postgres://admin:secret@db.external-host.com:5432/salemx_test",
			expectSuccess: false,
			expectedErr:   ErrNonLocalDatabaseHost,
		},
		{
			name:          "Malformed URL: rejected",
			url:           "://invalid-url:not-a-port",
			expectSuccess: false,
			expectedErr:   ErrMalformedDatabaseURL,
		},
		{
			name:          "Missing URL: rejected",
			url:           "",
			expectSuccess: false,
			expectedErr:   ErrEmptyDatabaseURL,
		},
		{
			name:          "Whitespace URL: rejected",
			url:           "   \t\n   ",
			expectSuccess: false,
			expectedErr:   ErrEmptyDatabaseURL,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			cfg, err := ValidateTestDatabaseURL(tc.url)
			if tc.expectSuccess {
				if err != nil {
					t.Fatalf("expected success, got error: %v", err)
				}
				if cfg == nil {
					t.Fatal("expected non-nil config on success")
				}
			} else {
				if err == nil {
					t.Fatalf("expected failure for %q, but succeeded", tc.name)
				}
				if tc.expectedErr != nil && !errors.Is(err, tc.expectedErr) {
					t.Fatalf("expected error wrapping %v, got %v", tc.expectedErr, err)
				}
				// Verify error message does not leak credentials
				errStr := err.Error()
				if strings.Contains(errStr, "secretpass") ||
					strings.Contains(errStr, "npg_secret") ||
					strings.Contains(errStr, "neondb_owner") {
					t.Fatalf("error message leaked credentials: %s", errStr)
				}
			}
		})
	}
}

func TestGenerateIsolatedTestSchemaName(t *testing.T) {
	name1, err := GenerateIsolatedTestSchemaName()
	if err != nil {
		t.Fatalf("unexpected error generating schema name: %v", err)
	}
	name2, err := GenerateIsolatedTestSchemaName()
	if err != nil {
		t.Fatalf("unexpected error generating second schema name: %v", err)
	}

	if name1 == name2 {
		t.Fatalf("expected distinct schema names, got %q == %q", name1, name2)
	}

	if !strings.HasPrefix(name1, "artist_alert_test_") {
		t.Fatalf("expected prefix 'artist_alert_test_', got %q", name1)
	}

	if len(name1) > 63 {
		t.Fatalf("PostgreSQL identifier must be <= 63 characters, got %d for %q", len(name1), name1)
	}
}
