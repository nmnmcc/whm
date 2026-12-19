// Package auth implements credential handling: password hashing, one-time
// passwords, random tokens and the admin permission model.
package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"runtime"
	"strings"

	"golang.org/x/crypto/argon2"
)

// Argon2id parameters (RFC 9106 second recommended option, 64 MiB).
const (
	argonTime    = 3
	argonMemory  = 64 * 1024
	argonThreads = 2
	argonKeyLen  = 32
	saltLen      = 16
	// MinPasswordLen is the shortest password accepted for new credentials.
	MinPasswordLen = 10
	// MaxPasswordLen bounds hashing work an attacker can request.
	MaxPasswordLen = 256
)

// ErrMismatch means the password does not match the hash.
var ErrMismatch = errors.New("auth: password mismatch")

// ErrWeakPassword means a new password is too short or too long.
var ErrWeakPassword = fmt.Errorf("auth: password must be %d to %d characters", MinPasswordLen, MaxPasswordLen)

// hashSlots bounds concurrent argon2 computations. Each one takes 64 MiB,
// so without a bound a burst of login attempts could exhaust memory.
var hashSlots = make(chan struct{}, max(2, runtime.GOMAXPROCS(0)))

func idKey(pw string, salt []byte, t, m uint32, p uint8, n uint32) []byte {
	hashSlots <- struct{}{}
	defer func() { <-hashSlots }()
	return argon2.IDKey([]byte(pw), salt, t, m, p, n)
}

// CheckNewPassword enforces length rules on a password being set.
// Length beats composition rules (NIST SP 800-63B).
func CheckNewPassword(pw string) error {
	if n := len([]rune(pw)); n < MinPasswordLen || len(pw) > MaxPasswordLen {
		return ErrWeakPassword
	}
	return nil
}

// HashPassword returns a PHC-formatted argon2id hash.
func HashPassword(pw string) (string, error) {
	if len(pw) > MaxPasswordLen {
		return "", ErrWeakPassword
	}
	salt := make([]byte, saltLen)
	rand.Read(salt)
	key := idKey(pw, salt, argonTime, argonMemory, argonThreads, argonKeyLen)
	enc := base64.RawStdEncoding
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version, argonMemory, argonTime, argonThreads, enc.EncodeToString(salt), enc.EncodeToString(key)), nil
}

// dummyHash is verified against when an account does not exist, so that
// login timing does not reveal which e-mail addresses are registered.
var dummyHash, _ = HashPassword("not a real password, only spends time")

// VerifyPassword checks pw against a hash from HashPassword. An empty hash
// (account without a password) never matches but costs the same time.
func VerifyPassword(hash, pw string) error {
	if hash == "" || len(pw) > MaxPasswordLen {
		_ = verify(dummyHash, pw) // only spends the time a real check would
		return ErrMismatch
	}
	return verify(hash, pw)
}

func verify(hash, pw string) error {
	parts := strings.Split(hash, "$")
	if len(parts) != 6 || parts[1] != "argon2id" {
		return errors.New("auth: unsupported hash format")
	}
	var v int
	var m uint32
	var t uint32
	var p uint8
	if _, err := fmt.Sscanf(parts[2], "v=%d", &v); err != nil || v != argon2.Version {
		return errors.New("auth: unsupported argon2 version")
	}
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &m, &t, &p); err != nil {
		return errors.New("auth: malformed hash parameters")
	}
	enc := base64.RawStdEncoding
	salt, err1 := enc.DecodeString(parts[4])
	want, err2 := enc.DecodeString(parts[5])
	if err1 != nil || err2 != nil || len(want) == 0 {
		return errors.New("auth: malformed hash")
	}
	got := idKey(pw, salt, t, m, p, uint32(len(want)))
	if subtle.ConstantTimeCompare(got, want) != 1 {
		return ErrMismatch
	}
	return nil
}

// NeedsRehash reports whether hash uses parameters weaker than current.
func NeedsRehash(hash string) bool {
	return !strings.HasPrefix(hash, fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$", argon2.Version, argonMemory, argonTime, argonThreads))
}

// Token returns a random URL-safe token with 256 bits of entropy and the
// SHA-256 digest under which it should be stored. Only the digest is kept,
// so a leaked database cannot be used to reset passwords.
func Token() (token string, digest []byte) {
	b := make([]byte, 32)
	rand.Read(b)
	token = base64.RawURLEncoding.EncodeToString(b)
	return token, Digest(token)
}

// EqualDigest compares digests in constant time.
func EqualDigest(a, b []byte) bool { return subtle.ConstantTimeCompare(a, b) == 1 }

// Digest hashes a token for storage or lookup.
func Digest(token string) []byte {
	h := sha256.Sum256([]byte(token))
	return h[:]
}

// RandomString returns n characters from alphabet chosen uniformly.
func RandomString(n int, alphabet string) string {
	out := make([]byte, n)
	limit := 256 - 256%len(alphabet) // reject to avoid modulo bias
	buf := make([]byte, 1)
	for i := 0; i < n; {
		rand.Read(buf)
		if int(buf[0]) >= limit {
			continue
		}
		out[i] = alphabet[int(buf[0])%len(alphabet)]
		i++
	}
	return string(out)
}

// GeneratePassword returns a strong password for provisioned accounts. The
// alphabet avoids characters that panels and shells commonly mangle.
func GeneratePassword() string {
	return RandomString(20, "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789")
}
