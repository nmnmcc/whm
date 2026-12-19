package store

import (
	"context"

	"github.com/nmnmcc/whm/internal/db"
)

// Departments.

// ListDepartments returns all departments in display order.
func ListDepartments(ctx context.Context, q db.Q) ([]Department, error) {
	return all[Department](ctx, q, `SELECT * FROM departments ORDER BY sort, name`)
}

// GetDepartment loads a department.
func GetDepartment(ctx context.Context, q db.Q, id int64) (Department, error) {
	return one[Department](ctx, q, `SELECT * FROM departments WHERE id=$1`, id)
}

// GetDepartmentByEmail finds the department that receives mail at addr.
func GetDepartmentByEmail(ctx context.Context, q db.Q, addr string) (Department, error) {
	return one[Department](ctx, q, `SELECT * FROM departments WHERE lower(email)=lower($1) LIMIT 1`, addr)
}

// SaveDepartment inserts or updates a department.
func SaveDepartment(ctx context.Context, q db.Q, d Department) (Department, error) {
	if d.ID == 0 {
		return one[Department](ctx, q, `INSERT INTO departments (name, email, description, clients_only, hidden, sort)
			VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, d.Name, d.Email, d.Description, d.ClientsOnly, d.Hidden, d.Sort)
	}
	return one[Department](ctx, q, `UPDATE departments SET name=$2, email=$3, description=$4, clients_only=$5, hidden=$6, sort=$7
		WHERE id=$1 RETURNING *`, d.ID, d.Name, d.Email, d.Description, d.ClientsOnly, d.Hidden, d.Sort)
}

// DeleteDepartment removes a department without tickets.
func DeleteDepartment(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM departments WHERE id=$1`, id)
}

// Tickets.

// CreateTicket inserts a ticket.
func CreateTicket(ctx context.Context, q db.Q, t Ticket) (Ticket, error) {
	if t.CC == nil {
		t.CC = []string{}
	}
	return one[Ticket](ctx, q, `INSERT INTO tickets (mask, access_key, department_id, client_id, contact_id, service_id, name,
		email, cc, subject, status, priority, assigned_to) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
		t.Mask, t.AccessKey, t.DepartmentID, t.ClientID, t.ContactID, t.ServiceID, t.Name, t.Email, t.CC, t.Subject,
		t.Status, t.Priority, t.AssignedTo)
}

// GetTicket loads a ticket.
func GetTicket(ctx context.Context, q db.Q, id int64) (Ticket, error) {
	return one[Ticket](ctx, q, `SELECT * FROM tickets WHERE id=$1`, id)
}

// GetTicketByMask loads a ticket by its public identifier.
func GetTicketByMask(ctx context.Context, q db.Q, mask string) (Ticket, error) {
	return one[Ticket](ctx, q, `SELECT * FROM tickets WHERE mask=$1`, mask)
}

// UpdateTicket writes the mutable columns of t.
func UpdateTicket(ctx context.Context, q db.Q, t Ticket) error {
	if t.CC == nil {
		t.CC = []string{}
	}
	return exec(ctx, q, `UPDATE tickets SET department_id=$2, service_id=$3, cc=$4, subject=$5, status=$6, priority=$7,
		assigned_to=$8, flagged=$9, last_reply_at=$10 WHERE id=$1`,
		t.ID, t.DepartmentID, t.ServiceID, t.CC, t.Subject, t.Status, t.Priority, t.AssignedTo, t.Flagged, t.LastReplyAt)
}

// TicketFilter narrows ListTickets.
type TicketFilter struct {
	ClientID     int64
	DepartmentID int64
	Departments  []int64 // any of these; empty = all
	Status       string  // "" = any; "active" = not closed
	AssignedTo   int64
	Search       string
}

// TicketRow is a ticket with names for lists.
type TicketRow struct {
	Ticket
	DepartmentName string  `json:"department_name"`
	ClientName     *string `json:"client_name"`
	AssigneeName   *string `json:"assignee_name"`
}

// ListTickets lists tickets, most recently active first.
func ListTickets(ctx context.Context, q db.Q, f TicketFilter, p Page) ([]TicketRow, int64, error) {
	var w where
	if f.ClientID != 0 {
		w.add(`t.client_id = ?`, f.ClientID)
	}
	if f.DepartmentID != 0 {
		w.add(`t.department_id = ?`, f.DepartmentID)
	}
	if len(f.Departments) > 0 {
		w.add(`t.department_id = ANY(?)`, f.Departments)
	}
	switch f.Status {
	case "":
	case "active":
		w.add(`t.status <> 'closed'`)
	default:
		w.add(`t.status = ?`, f.Status)
	}
	if f.AssignedTo != 0 {
		w.add(`t.assigned_to = ?`, f.AssignedTo)
	}
	if f.Search != "" {
		w.add(`(t.subject ILIKE ? OR t.mask = ? OR t.email ILIKE ?)`, like(f.Search), f.Search, like(f.Search))
	}
	n, err := scalar[int64](ctx, q, `SELECT count(*) FROM tickets t`+w.sql(), w.args...)
	if err != nil {
		return nil, 0, err
	}
	rows, err := all[TicketRow](ctx, q, `SELECT t.*, d.name AS department_name,
		c.first_name || ' ' || c.last_name AS client_name, a.name AS assignee_name
		FROM tickets t JOIN departments d ON d.id=t.department_id
		LEFT JOIN clients c ON c.id=t.client_id LEFT JOIN admins a ON a.id=t.assigned_to`+w.sql()+
		` ORDER BY t.last_reply_at DESC`+w.page(p), w.args...)
	return rows, n, err
}

// AddReply inserts a reply.
func AddReply(ctx context.Context, q db.Q, r TicketReply) (TicketReply, error) {
	return one[TicketReply](ctx, q, `INSERT INTO ticket_replies (ticket_id, admin_id, client_id, contact_id, name, email, message, internal)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, r.TicketID, r.AdminID, r.ClientID, r.ContactID, r.Name, r.Email, r.Message, r.Internal)
}

// TicketReplyRow is a reply with the author's display name.
type TicketReplyRow struct {
	TicketReply
	Author string `json:"author"`
}

// TicketReplies returns a ticket's replies in order; internal notes only
// when withInternal.
func TicketReplies(ctx context.Context, q db.Q, ticketID int64, withInternal bool) ([]TicketReplyRow, error) {
	return all[TicketReplyRow](ctx, q, `SELECT r.*, COALESCE(a.name, c.first_name || ' ' || c.last_name, k.first_name || ' ' || k.last_name, r.name) AS author
		FROM ticket_replies r LEFT JOIN admins a ON a.id=r.admin_id LEFT JOIN clients c ON c.id=r.client_id
		LEFT JOIN contacts k ON k.id=r.contact_id
		WHERE r.ticket_id=$1 AND ($2 OR NOT r.internal) ORDER BY r.id`, ticketID, withInternal)
}

// RateReply stores a client's rating of a staff reply.
func RateReply(ctx context.Context, q db.Q, ticketID, replyID int64, rating int16) error {
	return exec(ctx, q, `UPDATE ticket_replies SET rating=$3 WHERE id=$1 AND ticket_id=$2 AND admin_id IS NOT NULL`, replyID, ticketID, rating)
}

// AddAttachment records an uploaded file.
func AddAttachment(ctx context.Context, q db.Q, a Attachment) (Attachment, error) {
	return one[Attachment](ctx, q, `INSERT INTO attachments (ticket_id, reply_id, filename, mime, size, sha256, stored_as)
		VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, a.TicketID, a.ReplyID, a.Filename, a.Mime, a.Size, a.SHA256, a.StoredAs)
}

// TicketAttachments returns a ticket's attachments.
func TicketAttachments(ctx context.Context, q db.Q, ticketID int64) ([]Attachment, error) {
	return all[Attachment](ctx, q, `SELECT * FROM attachments WHERE ticket_id=$1 ORDER BY id`, ticketID)
}

// GetAttachment loads an attachment of a ticket.
func GetAttachment(ctx context.Context, q db.Q, ticketID, id int64) (Attachment, error) {
	return one[Attachment](ctx, q, `SELECT * FROM attachments WHERE id=$1 AND ticket_id=$2`, id, ticketID)
}

// StaleAnsweredTickets returns answered tickets idle for at least hours.
func StaleAnsweredTickets(ctx context.Context, q db.Q, hours int) ([]Ticket, error) {
	return all[Ticket](ctx, q, `SELECT * FROM tickets WHERE status='answered' AND last_reply_at < now() - make_interval(hours => $1)`, hours)
}

// TicketCounts returns the number of tickets per status (excluding closed).
func TicketCounts(ctx context.Context, q db.Q) (map[string]int64, error) {
	rows, err := q.Query(ctx, `SELECT status, count(*) FROM tickets WHERE status <> 'closed' GROUP BY status`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	m := map[string]int64{}
	for rows.Next() {
		var s string
		var n int64
		if err := rows.Scan(&s, &n); err != nil {
			return nil, err
		}
		m[s] = n
	}
	return m, rows.Err()
}

// Predefined replies.

// ListPredefinedReplies returns canned replies.
func ListPredefinedReplies(ctx context.Context, q db.Q) ([]PredefinedReply, error) {
	return all[PredefinedReply](ctx, q, `SELECT * FROM predefined_replies ORDER BY name`)
}

// SavePredefinedReply inserts or updates a canned reply.
func SavePredefinedReply(ctx context.Context, q db.Q, r PredefinedReply) (PredefinedReply, error) {
	if r.ID == 0 {
		return one[PredefinedReply](ctx, q, `INSERT INTO predefined_replies (name, message) VALUES ($1,$2) RETURNING *`, r.Name, r.Message)
	}
	return one[PredefinedReply](ctx, q, `UPDATE predefined_replies SET name=$2, message=$3 WHERE id=$1 RETURNING *`, r.ID, r.Name, r.Message)
}

// DeletePredefinedReply removes a canned reply.
func DeletePredefinedReply(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM predefined_replies WHERE id=$1`, id)
}
