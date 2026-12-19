package manual

import (
	"context"
	"errors"
	"testing"

	"github.com/nmnmcc/whm/internal/registrar"
)

func TestManual(t *testing.T) {
	ctx := context.Background()
	var r Registrar
	d := registrar.Domain{Name: "example.com", Years: 1}

	accepted := []struct {
		op  string
		err error
	}{
		{"register", r.Register(ctx, nil, d)},
		{"transfer", r.Transfer(ctx, nil, d)},
		{"renew", r.Renew(ctx, nil, "example.com", 2)},
	}
	for _, tt := range accepted {
		if tt.err != nil {
			t.Errorf("%s: %v", tt.op, tt.err)
		}
	}

	_, checkErr := r.Check(ctx, nil, []string{"example.com"})
	_, infoErr := r.Info(ctx, nil, "example.com")
	_, eppErr := r.EPPCode(ctx, nil, "example.com")
	unsupported := []struct {
		op  string
		err error
	}{
		{"check", checkErr},
		{"info", infoErr},
		{"epp", eppErr},
		{"ns", r.SetNameservers(ctx, nil, "example.com", []string{"ns1.example.net"})},
		{"lock", r.SetLock(ctx, nil, "example.com", true)},
	}
	for _, tt := range unsupported {
		if !errors.Is(tt.err, registrar.ErrNotSupported) {
			t.Errorf("%s: got %v, want ErrNotSupported", tt.op, tt.err)
		}
	}

	invalid := []error{
		r.Register(ctx, nil, registrar.Domain{Name: "Bad Name"}),
		r.Transfer(ctx, nil, registrar.Domain{Name: "com"}),
		r.Renew(ctx, nil, "example..com", 1),
		r.Renew(ctx, nil, "example.com", 0),
	}
	for i, err := range invalid {
		if err == nil {
			t.Errorf("invalid input %d accepted", i)
		}
	}
}
