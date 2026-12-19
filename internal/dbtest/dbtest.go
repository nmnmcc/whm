// Package dbtest gives each test its own migrated PostgreSQL database, so
// tests of different packages can run in parallel.
package dbtest

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/db"
)

// New creates a database for t on the server of WHM_TEST_DATABASE_URL and
// drops it when t ends. The role in the URL must be allowed to create
// databases. Without the variable the test is skipped.
func New(t testing.TB) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("WHM_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("WHM_TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close(ctx)
	name := "whm_test_" + auth.RandomString(12, "abcdefghijklmnopqrstuvwxyz")
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		conn, err := pgx.Connect(ctx, url)
		if err != nil {
			t.Error(err)
			return
		}
		defer conn.Close(ctx)
		if _, err := conn.Exec(ctx, "DROP DATABASE "+name+" WITH (FORCE)"); err != nil {
			t.Error(err)
		}
	})
	base, query, _ := strings.Cut(url, "?")
	i := strings.LastIndex(base, "/")
	pool, err := db.Open(ctx, fmt.Sprintf("%s/%s?%s", base[:i], name, query))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if err := db.Migrate(ctx, pool, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatal(err)
	}
	return pool
}
