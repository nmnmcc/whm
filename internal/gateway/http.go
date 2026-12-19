package gateway

import (
	"fmt"
	"io"
	"net/http"
)

// MaxBody bounds the size of a notification a gateway will read. Processor
// events are a few kilobytes; anything larger is not one.
const MaxBody = 1 << 20

// ReadBody reads a request body of at most MaxBody bytes.
func ReadBody(r *http.Request) ([]byte, error) {
	if r.Body == nil {
		return nil, fmt.Errorf("%w: empty body", ErrInvalid)
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, MaxBody+1))
	if err != nil {
		return nil, fmt.Errorf("gateway: reading body: %w", err)
	}
	if len(b) > MaxBody {
		return nil, fmt.Errorf("%w: body exceeds %d bytes", ErrInvalid, MaxBody)
	}
	if len(b) == 0 {
		return nil, fmt.Errorf("%w: empty body", ErrInvalid)
	}
	return b, nil
}
