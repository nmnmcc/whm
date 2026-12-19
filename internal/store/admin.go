package store

import (
	"context"
	"net/netip"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/nmnmcc/whm/internal/db"
)

// Admin roles.

// ListAdminRoles returns all roles.
func ListAdminRoles(ctx context.Context, q db.Q) ([]AdminRole, error) {
	return all[AdminRole](ctx, q, `SELECT * FROM admin_roles ORDER BY id`)
}

// GetAdminRole loads a role.
func GetAdminRole(ctx context.Context, q db.Q, id int64) (AdminRole, error) {
	return one[AdminRole](ctx, q, `SELECT * FROM admin_roles WHERE id=$1`, id)
}

// SaveAdminRole inserts or updates a role.
func SaveAdminRole(ctx context.Context, q db.Q, r AdminRole) (AdminRole, error) {
	if r.Permissions == nil {
		r.Permissions = []string{}
	}
	if r.ID == 0 {
		return one[AdminRole](ctx, q, `INSERT INTO admin_roles (name, permissions) VALUES ($1,$2) RETURNING *`, r.Name, r.Permissions)
	}
	return one[AdminRole](ctx, q, `UPDATE admin_roles SET name=$2, permissions=$3 WHERE id=$1 RETURNING *`, r.ID, r.Name, r.Permissions)
}

// DeleteAdminRole removes a role nobody holds.
func DeleteAdminRole(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM admin_roles WHERE id=$1`, id)
}

// Admins.

// CountAdmins returns the number of admin accounts.
func CountAdmins(ctx context.Context, q db.Q) (int64, error) {
	return scalar[int64](ctx, q, `SELECT count(*) FROM admins`)
}

// ListAdmins returns all admins.
func ListAdmins(ctx context.Context, q db.Q) ([]Admin, error) {
	return all[Admin](ctx, q, `SELECT * FROM admins ORDER BY name`)
}

// GetAdmin loads an admin.
func GetAdmin(ctx context.Context, q db.Q, id int64) (Admin, error) {
	return one[Admin](ctx, q, `SELECT * FROM admins WHERE id=$1`, id)
}

// GetAdminByEmail loads an admin by e-mail.
func GetAdminByEmail(ctx context.Context, q db.Q, email string) (Admin, error) {
	return one[Admin](ctx, q, `SELECT * FROM admins WHERE lower(email)=lower($1)`, strings.TrimSpace(email))
}

// SaveAdmin inserts or updates an admin. On update an empty PasswordHash
// keeps the current password.
func SaveAdmin(ctx context.Context, q db.Q, a Admin) (Admin, error) {
	if a.ID == 0 {
		return one[Admin](ctx, q, `INSERT INTO admins (role_id, email, name, password_hash, disabled) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
			a.RoleID, a.Email, a.Name, a.PasswordHash, a.Disabled)
	}
	return one[Admin](ctx, q, `UPDATE admins SET role_id=$2, email=$3, name=$4, disabled=$5,
		password_hash = CASE WHEN $6 <> '' THEN $6 ELSE password_hash END WHERE id=$1 RETURNING *`,
		a.ID, a.RoleID, a.Email, a.Name, a.Disabled, a.PasswordHash)
}

// SetAdminTOTP sets or clears an admin's TOTP secret.
func SetAdminTOTP(ctx context.Context, q db.Q, id int64, secret string) error {
	return exec(ctx, q, `UPDATE admins SET totp_secret=$2 WHERE id=$1`, id, secret)
}

// TouchAdminLogin records a successful login.
func TouchAdminLogin(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `UPDATE admins SET last_login_at=now() WHERE id=$1`, id)
}

// AdminDepartments returns the departments an admin is assigned to.
func AdminDepartments(ctx context.Context, q db.Q, adminID int64) ([]int64, error) {
	rows, err := q.Query(ctx, `SELECT department_id FROM admin_departments WHERE admin_id=$1`, adminID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}

// SetAdminDepartments replaces an admin's department assignments.
func SetAdminDepartments(ctx context.Context, q db.Q, adminID int64, depts []int64) error {
	if _, err := q.Exec(ctx, `DELETE FROM admin_departments WHERE admin_id=$1`, adminID); err != nil {
		return err
	}
	_, err := q.Exec(ctx, `INSERT INTO admin_departments (admin_id, department_id) SELECT $1, unnest($2::bigint[])`, adminID, depts)
	return err
}

// API keys.

// CreateAPIKey stores a key (only the secret's hash).
func CreateAPIKey(ctx context.Context, q db.Q, k APIKey) (APIKey, error) {
	if k.AllowedIPs == nil {
		k.AllowedIPs = []netip.Prefix{}
	}
	return one[APIKey](ctx, q, `INSERT INTO api_keys (admin_id, identifier, secret_hash, description, allowed_ips)
		VALUES ($1,$2,$3,$4,$5) RETURNING *`, k.AdminID, k.Identifier, k.SecretHash, k.Description, k.AllowedIPs)
}

// GetAPIKey loads a key by identifier.
func GetAPIKey(ctx context.Context, q db.Q, identifier string) (APIKey, error) {
	return one[APIKey](ctx, q, `SELECT * FROM api_keys WHERE identifier=$1`, identifier)
}

// ListAPIKeys returns all keys.
func ListAPIKeys(ctx context.Context, q db.Q) ([]APIKey, error) {
	return all[APIKey](ctx, q, `SELECT * FROM api_keys ORDER BY id`)
}

// DeleteAPIKey revokes a key.
func DeleteAPIKey(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM api_keys WHERE id=$1`, id)
}

// TouchAPIKey records use of a key, at most once a minute to spare writes.
func TouchAPIKey(ctx context.Context, q db.Q, id int64) error {
	_, err := q.Exec(ctx, `UPDATE api_keys SET last_used_at=now() WHERE id=$1 AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')`, id)
	return err
}

// One-time tokens.

// PutToken stores a token digest for purpose and subject.
func PutToken(ctx context.Context, q db.Q, digest []byte, purpose, subject string, ttl time.Duration) error {
	_, err := q.Exec(ctx, `INSERT INTO tokens (hash, purpose, subject, expires_at) VALUES ($1,$2,$3,$4)`,
		digest, purpose, subject, time.Now().Add(ttl))
	return err
}

// TakeToken consumes a token, returning its subject. Consuming deletes it,
// so a token works once.
func TakeToken(ctx context.Context, q db.Q, digest []byte, purpose string) (string, error) {
	return scalar[string](ctx, q, `DELETE FROM tokens WHERE hash=$1 AND purpose=$2 AND expires_at > now() RETURNING subject`, digest, purpose)
}

// DropTokens deletes every token of a subject for purpose.
func DropTokens(ctx context.Context, q db.Q, purpose, subject string) error {
	_, err := q.Exec(ctx, `DELETE FROM tokens WHERE purpose=$1 AND subject=$2`, purpose, subject)
	return err
}

// PurgeExpired deletes expired tokens.
func PurgeExpired(ctx context.Context, q db.Q) error {
	_, err := q.Exec(ctx, `DELETE FROM tokens WHERE expires_at < now()`)
	return err
}

// Audit and logs.

// LogActivity appends an audit entry.
func LogActivity(ctx context.Context, q db.Q, actor string, clientID *int64, ip, msg string) error {
	_, err := q.Exec(ctx, `INSERT INTO activity_log (actor, client_id, message, ip) VALUES ($1,$2,$3,$4)`, actor, clientID, msg, ip)
	return err
}

// ListActivity returns audit entries, newest first.
func ListActivity(ctx context.Context, q db.Q, clientID int64, p Page) ([]Activity, error) {
	var w where
	if clientID != 0 {
		w.add(`client_id = ?`, clientID)
	}
	return all[Activity](ctx, q, `SELECT * FROM activity_log`+w.sql()+` ORDER BY id DESC`+w.page(p), w.args...)
}

// LogModule records an external call.
func LogModule(ctx context.Context, q db.Q, m ModuleLog) error {
	_, err := q.Exec(ctx, `INSERT INTO module_log (module, action, request, response, error) VALUES ($1,$2,$3,$4,$5)`,
		m.Module, m.Action, m.Request, m.Response, m.Error)
	return err
}

// ListModuleLog returns module calls, newest first.
func ListModuleLog(ctx context.Context, q db.Q, p Page) ([]ModuleLog, error) {
	var w where
	return all[ModuleLog](ctx, q, `SELECT * FROM module_log ORDER BY id DESC`+w.page(p), w.args...)
}

// Email templates and log.

// GetEmailTemplate loads a template.
func GetEmailTemplate(ctx context.Context, q db.Q, name string) (EmailTemplate, error) {
	return one[EmailTemplate](ctx, q, `SELECT * FROM email_templates WHERE name=$1`, name)
}

// ListEmailTemplates returns all templates.
func ListEmailTemplates(ctx context.Context, q db.Q) ([]EmailTemplate, error) {
	return all[EmailTemplate](ctx, q, `SELECT * FROM email_templates ORDER BY kind, name`)
}

// SaveEmailTemplate inserts or updates a template.
func SaveEmailTemplate(ctx context.Context, q db.Q, t EmailTemplate) error {
	_, err := q.Exec(ctx, `INSERT INTO email_templates (name, kind, subject, body, disabled, custom) VALUES ($1,$2,$3,$4,$5,$6)
		ON CONFLICT (name) DO UPDATE SET subject=$3, body=$4, disabled=$5`, t.Name, t.Kind, t.Subject, t.Body, t.Disabled, t.Custom)
	return err
}

// EnsureEmailTemplate inserts a default template if absent.
func EnsureEmailTemplate(ctx context.Context, q db.Q, t EmailTemplate) error {
	_, err := q.Exec(ctx, `INSERT INTO email_templates (name, kind, subject, body) VALUES ($1,$2,$3,$4) ON CONFLICT (name) DO NOTHING`,
		t.Name, t.Kind, t.Subject, t.Body)
	return err
}

// LogEmail records a sent message.
func LogEmail(ctx context.Context, q db.Q, e EmailLog) error {
	_, err := q.Exec(ctx, `INSERT INTO email_log (client_id, recipient, subject, body, error) VALUES ($1,$2,$3,$4,$5)`,
		e.ClientID, e.Recipient, e.Subject, e.Body, e.Error)
	return err
}

// ListEmailLog returns sent messages, newest first.
func ListEmailLog(ctx context.Context, q db.Q, clientID int64, p Page) ([]EmailLog, error) {
	var w where
	if clientID != 0 {
		w.add(`client_id = ?`, clientID)
	}
	return all[EmailLog](ctx, q, `SELECT * FROM email_log`+w.sql()+` ORDER BY id DESC`+w.page(p), w.args...)
}

// GetEmailLog loads one logged message.
func GetEmailLog(ctx context.Context, q db.Q, id int64) (EmailLog, error) {
	return one[EmailLog](ctx, q, `SELECT * FROM email_log WHERE id=$1`, id)
}

// DeleteEmailTemplate removes a custom template; built-in ones stay.
func DeleteEmailTemplate(ctx context.Context, q db.Q, name string) error {
	return exec(ctx, q, `DELETE FROM email_templates WHERE name=$1 AND custom`, name)
}
