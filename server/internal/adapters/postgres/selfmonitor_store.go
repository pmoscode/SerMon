package postgres

import (
	"context"
	"fmt"

	"github.com/pmoscode/SerMon/server/internal/app/selfmonitor"
)

// SelfMonitorStore reads what the self-monitoring needs (M2-24): the superadmins' addresses (a
// definer function, nothing else of users), the size of the database and the jobs and extension
// of TimescaleDB (V1-35).
type SelfMonitorStore struct{ db *DB }

// NewSelfMonitorStore returns the store.
func NewSelfMonitorStore(db *DB) *SelfMonitorStore { return &SelfMonitorStore{db: db} }

// Superadmins returns the addresses of the superadmins.
func (s *SelfMonitorStore) Superadmins(ctx context.Context) ([]string, error) {
	emails, err := s.db.withoutTenant().SuperadminEmails(ctx)
	if err != nil {
		return nil, fmt.Errorf("superadmin addresses: %w", err)
	}
	return emails, nil
}

// DatabaseSize returns the size of the database in bytes.
func (s *SelfMonitorStore) DatabaseSize(ctx context.Context) (int64, error) {
	size, err := s.db.withoutTenant().DatabaseSize(ctx)
	if err != nil {
		return 0, fmt.Errorf("database size: %w", err)
	}
	return size, nil
}

// FailedJobs returns the jobs of TimescaleDB whose last run failed.
func (s *SelfMonitorStore) FailedJobs(ctx context.Context) ([]selfmonitor.FailedJob, error) {
	rows, err := s.db.withoutTenant().DatabaseJobsFailed(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed database jobs: %w", err)
	}
	jobs := make([]selfmonitor.FailedJob, 0, len(rows))
	for _, r := range rows {
		job := selfmonitor.FailedJob{ID: int(r.JobID), Name: r.Job}
		if !r.NeverSucceeded {
			job.LastSuccess = r.LastSuccess
		}
		jobs = append(jobs, job)
	}
	return jobs, nil
}

// TimescaleDB returns the installed version of the extension and the one of the image's library.
func (s *SelfMonitorStore) TimescaleDB(ctx context.Context) (installed, available string, err error) {
	v, err := s.db.withoutTenant().TimescaleDBVersions(ctx)
	if err != nil {
		return "", "", fmt.Errorf("TimescaleDB versions: %w", err)
	}
	return v.Installed, v.Available, nil
}
