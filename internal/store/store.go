package store

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/nmnmcc/whm/internal/db"
)

// ErrNotFound is returned when a lookup matches no row.
var ErrNotFound = errors.New("not found")

// one runs a query expected to return exactly one row and scans it into T
// by column name.
func one[T any](ctx context.Context, q db.Q, sql string, args ...any) (T, error) {
	rows, err := q.Query(ctx, sql, args...)
	if err != nil {
		var zero T
		return zero, err
	}
	v, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByNameLax[T])
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return v, err
}

// all runs a query and scans every row into T by column name.
func all[T any](ctx context.Context, q db.Q, sql string, args ...any) ([]T, error) {
	rows, err := q.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByNameLax[T])
}

// scalar runs a query returning a single value.
func scalar[T any](ctx context.Context, q db.Q, sql string, args ...any) (T, error) {
	var v T
	err := q.QueryRow(ctx, sql, args...).Scan(&v)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return v, err
}

// exec runs a statement and reports ErrNotFound if it touched no row.
func exec(ctx context.Context, q db.Q, sql string, args ...any) error {
	tag, err := q.Exec(ctx, sql, args...)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// Page selects a window of a list.
type Page struct {
	Limit  int
	Offset int
}

// Clamp bounds the page to sane values.
func (p Page) Clamp() Page {
	if p.Limit <= 0 || p.Limit > 500 {
		p.Limit = 50
	}
	if p.Offset < 0 {
		p.Offset = 0
	}
	return p
}

// where accumulates SQL conditions with positional arguments. It exists so
// that filtered list queries never build SQL from user input: callers add
// fixed fragments and the values travel as parameters.
type where struct {
	conds []string
	args  []any
}

// add appends a condition; each "?" in frag is replaced by the next
// positional placeholder and consumes one value.
func (w *where) add(frag string, vals ...any) {
	for _, v := range vals {
		w.args = append(w.args, v)
		frag = strings.Replace(frag, "?", fmt.Sprintf("$%d", len(w.args)), 1)
	}
	w.conds = append(w.conds, frag)
}

func (w *where) sql() string {
	if len(w.conds) == 0 {
		return ""
	}
	return " WHERE " + strings.Join(w.conds, " AND ")
}

// page appends LIMIT/OFFSET as parameters and returns the SQL fragment.
func (w *where) page(p Page) string {
	p = p.Clamp()
	w.args = append(w.args, p.Limit, p.Offset)
	return fmt.Sprintf(" LIMIT $%d OFFSET $%d", len(w.args)-1, len(w.args))
}

// like escapes s for use in an ILIKE pattern.
func like(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return "%" + r.Replace(s) + "%"
}
