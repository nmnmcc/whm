package core

import (
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net/mail"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/store"
)

// Upload is a file attached to a ticket message.
type Upload struct {
	Name string
	Mime string
	Body io.Reader
}

// OpenTicketInput opens a ticket. Either ClientID or Name+Email is set.
type OpenTicketInput struct {
	ClientID     int64    `json:"client_id"`
	ContactID    int64    `json:"-"`
	Name         string   `json:"name"`
	Email        string   `json:"email"`
	DepartmentID int64    `json:"department_id"`
	ServiceID    int64    `json:"service_id"`
	Subject      string   `json:"subject"`
	Message      string   `json:"message"`
	Priority     string   `json:"priority"`
	Uploads      []Upload `json:"-"`
	ByAdmin      int64    `json:"-"` // staff opening a ticket on behalf of a client
}

// OpenTicket creates a ticket with its first message.
func (c *Core) OpenTicket(ctx context.Context, a Actor, in OpenTicketInput) (store.Ticket, error) {
	var t store.Ticket
	in.Subject, in.Message = cleanLine(in.Subject), strings.TrimSpace(in.Message)
	if in.Subject == "" || in.Message == "" {
		return t, Userf("subject and message are required")
	}
	if len(in.Subject) > 250 || len(in.Message) > 64<<10 {
		return t, Userf("subject or message is too long")
	}
	if in.Priority == "" {
		in.Priority = "medium"
	}
	if in.Priority != "low" && in.Priority != "medium" && in.Priority != "high" {
		return t, Userf("invalid priority")
	}
	dept, err := store.GetDepartment(ctx, c.DB, in.DepartmentID)
	if err != nil {
		return t, Userf("please choose a department")
	}
	if in.ClientID == 0 {
		if dept.ClientsOnly {
			return t, Userf("please sign in to contact this department")
		}
		addr, err := mail.ParseAddress(in.Email)
		if err != nil || cleanLine(in.Name) == "" {
			return t, Userf("your name and a valid e-mail address are required")
		}
		in.Email, in.Name = addr.Address, cleanLine(in.Name)
	}
	if in.ServiceID != 0 {
		s, err := store.GetService(ctx, c.DB, in.ServiceID)
		if err != nil || s.ClientID != in.ClientID {
			return t, Userf("invalid related service")
		}
	}
	files, err := c.saveUploads(in.Uploads)
	if err != nil {
		return t, err
	}
	err = c.tx(ctx, func(tx db.Tx) error {
		t = store.Ticket{Mask: auth.RandomString(8, "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"),
			AccessKey: auth.RandomString(24, "abcdefghijkmnopqrstuvwxyz23456789"), DepartmentID: dept.ID,
			Name: in.Name, Email: in.Email, Subject: in.Subject, Status: "open", Priority: in.Priority}
		if in.ClientID != 0 {
			t.ClientID = &in.ClientID
		}
		if in.ContactID != 0 {
			t.ContactID = &in.ContactID
		}
		if in.ServiceID != 0 {
			t.ServiceID = &in.ServiceID
		}
		if t, err = store.CreateTicket(ctx, tx, t); err != nil {
			return err
		}
		r := store.TicketReply{TicketID: t.ID, ClientID: t.ClientID, ContactID: t.ContactID, Name: in.Name, Email: in.Email, Message: in.Message}
		if in.ByAdmin != 0 {
			r = store.TicketReply{TicketID: t.ID, AdminID: &in.ByAdmin, Message: in.Message}
			t.Status = "answered"
			if err := store.UpdateTicket(ctx, tx, t); err != nil {
				return err
			}
		}
		if r, err = store.AddReply(ctx, tx, r); err != nil {
			return err
		}
		if err := c.recordUploads(ctx, tx, t.ID, r.ID, files); err != nil {
			return err
		}
		cid := int64(0)
		if t.ClientID != nil {
			cid = *t.ClientID
		}
		to := []string(nil)
		if cid == 0 {
			to = []string{t.Email}
		}
		tpl := "ticket_opened"
		if in.ByAdmin != 0 {
			tpl = "ticket_reply"
		}
		if err := c.email(ctx, tx, EmailArgs{Template: tpl, ClientID: cid, To: to, Refs: refs("ticket", t.ID, "reply", r.ID)}); err != nil {
			return err
		}
		if in.ByAdmin == 0 {
			if err := c.notifyStaff(ctx, tx, dept, t.ID, r.ID); err != nil {
				return err
			}
		}
		return c.audit(ctx, tx, a, cid, "Opened ticket #%s", t.Mask)
	})
	if err != nil {
		removeFiles(c.DataDir, files)
	}
	return t, err
}

func (c *Core) notifyStaff(ctx context.Context, tx db.Tx, dept store.Department, ticketID, replyID int64) error {
	to := dept.Email
	if to == "" {
		to = c.Settings().CompanyEmail
	}
	if to == "" {
		return nil
	}
	return c.email(ctx, tx, EmailArgs{Template: "admin_ticket", To: []string{to}, Refs: refs("ticket", ticketID, "reply", replyID)})
}

// ReplyInput is a message added to a ticket.
type ReplyInput struct {
	TicketID  int64    `json:"-"`
	AdminID   int64    `json:"-"` // staff reply when set
	ClientID  int64    `json:"-"` // client reply when set; otherwise a guest
	ContactID int64    `json:"-"`
	Message   string   `json:"message"`
	Internal  bool     `json:"internal"` // staff note
	Status    string   `json:"status"`   // staff may set the resulting status
	Uploads   []Upload `json:"-"`
}

// ReplyTicket adds a message and updates the ticket's status.
func (c *Core) ReplyTicket(ctx context.Context, a Actor, in ReplyInput) error {
	in.Message = strings.TrimSpace(in.Message)
	if in.Message == "" || len(in.Message) > 64<<10 {
		return Userf("a message of reasonable length is required")
	}
	files, err := c.saveUploads(in.Uploads)
	if err != nil {
		return err
	}
	err = c.tx(ctx, func(tx db.Tx) error {
		t, err := store.GetTicket(ctx, tx, in.TicketID)
		if err != nil {
			return err
		}
		r := store.TicketReply{TicketID: t.ID, Message: in.Message}
		switch {
		case in.AdminID != 0:
			r.AdminID, r.Internal = &in.AdminID, in.Internal
			if !in.Internal {
				t.Status = "answered"
			}
			if in.Status != "" {
				t.Status = in.Status
			}
		default:
			if in.ClientID != 0 {
				r.ClientID = &in.ClientID
			} else {
				r.Name, r.Email = t.Name, t.Email
			}
			if in.ContactID != 0 {
				r.ContactID = &in.ContactID
			}
			t.Status = "customer_reply"
		}
		if !in.Internal {
			t.LastReplyAt = time.Now()
		}
		if err := store.UpdateTicket(ctx, tx, t); err != nil {
			return err
		}
		if r, err = store.AddReply(ctx, tx, r); err != nil {
			return err
		}
		if err := c.recordUploads(ctx, tx, t.ID, r.ID, files); err != nil {
			return err
		}
		cid := int64(0)
		if t.ClientID != nil {
			cid = *t.ClientID
		}
		switch {
		case in.Internal:
		case in.AdminID != 0:
			to := []string(nil)
			if cid == 0 {
				to = []string{t.Email}
			}
			if err := c.email(ctx, tx, EmailArgs{Template: "ticket_reply", ClientID: cid, To: to, Refs: refs("ticket", t.ID, "reply", r.ID)}); err != nil {
				return err
			}
		default:
			dept, err := store.GetDepartment(ctx, tx, t.DepartmentID)
			if err != nil {
				return err
			}
			if err := c.notifyStaff(ctx, tx, dept, t.ID, r.ID); err != nil {
				return err
			}
		}
		return c.audit(ctx, tx, a, cid, "Replied to ticket #%s", t.Mask)
	})
	if err != nil {
		removeFiles(c.DataDir, files)
	}
	return err
}

// TicketUpdate is a staff change to ticket metadata.
type TicketUpdate struct {
	ID           int64  `json:"-"`
	DepartmentID int64  `json:"department_id"`
	Status       string `json:"status"`
	Priority     string `json:"priority"`
	AssignedTo   int64  `json:"assigned_to"`
	Flagged      bool   `json:"flagged"`
}

// UpdateTicket changes a ticket's metadata.
func (c *Core) UpdateTicket(ctx context.Context, a Actor, u TicketUpdate) error {
	return c.tx(ctx, func(tx db.Tx) error {
		t, err := store.GetTicket(ctx, tx, u.ID)
		if err != nil {
			return err
		}
		if u.DepartmentID != 0 {
			t.DepartmentID = u.DepartmentID
		}
		if u.Status != "" {
			t.Status = u.Status
		}
		if u.Priority != "" {
			t.Priority = u.Priority
		}
		t.AssignedTo = nil
		if u.AssignedTo != 0 {
			t.AssignedTo = &u.AssignedTo
		}
		t.Flagged = u.Flagged
		if err := store.UpdateTicket(ctx, tx, t); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, 0, "Updated ticket #%s", t.Mask)
	})
}

// CloseTicket closes a ticket.
func (c *Core) CloseTicket(ctx context.Context, a Actor, id int64) error {
	return c.tx(ctx, func(tx db.Tx) error {
		t, err := store.GetTicket(ctx, tx, id)
		if err != nil {
			return err
		}
		t.Status = "closed"
		if err := store.UpdateTicket(ctx, tx, t); err != nil {
			return err
		}
		var cid int64
		if t.ClientID != nil {
			cid = *t.ClientID
		}
		return c.audit(ctx, tx, a, cid, "Closed ticket #%s", t.Mask)
	})
}

type savedFile struct {
	Upload
	stored string
	size   int64
	sum    []byte
}

// saveUploads checks and writes uploads to the attachments directory under
// random names. Original names are only ever metadata: they never form a
// path, so a name like "../../etc/passwd" is harmless.
func (c *Core) saveUploads(ups []Upload) ([]savedFile, error) {
	if len(ups) == 0 {
		return nil, nil
	}
	s := c.Settings()
	if len(ups) > 10 {
		return nil, Userf("at most 10 attachments per message")
	}
	dir := filepath.Join(c.DataDir, "attachments")
	if err := os.MkdirAll(dir, 0o750); err != nil {
		return nil, err
	}
	root, err := os.OpenRoot(dir) // files are created in dir and nowhere else
	if err != nil {
		return nil, err
	}
	defer root.Close()
	var out []savedFile
	for _, u := range ups {
		name := filepath.Base(strings.ReplaceAll(cleanLine(u.Name), "\\", "/"))
		ext := extension(name)
		if !contains(s.AttachmentTypes, ext) {
			removeFiles(c.DataDir, out)
			return nil, Userf("files of type %q are not accepted", ext)
		}
		stored := auth.RandomString(32, "abcdefghijklmnopqrstuvwxyz0123456789")
		f, err := root.OpenFile(stored, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
		if err != nil {
			removeFiles(c.DataDir, out)
			return nil, err
		}
		h := sha256.New()
		limit := int64(s.AttachmentMaxMB) << 20
		n, err := io.Copy(io.MultiWriter(f, h), io.LimitReader(u.Body, limit+1))
		cerr := f.Close()
		sf := savedFile{Upload: Upload{Name: name, Mime: u.Mime}, stored: stored, size: n, sum: h.Sum(nil)}
		out = append(out, sf)
		if err == nil {
			err = cerr
		}
		if err != nil || n > limit {
			removeFiles(c.DataDir, out)
			if err != nil {
				return nil, err
			}
			return nil, Userf("%s is larger than %d MB", name, s.AttachmentMaxMB)
		}
	}
	return out, nil
}

func (c *Core) recordUploads(ctx context.Context, tx db.Tx, ticketID, replyID int64, files []savedFile) error {
	for _, f := range files {
		if _, err := store.AddAttachment(ctx, tx, store.Attachment{TicketID: ticketID, ReplyID: &replyID, Filename: f.Name,
			Mime: f.Mime, Size: f.size, SHA256: f.sum, StoredAs: f.stored}); err != nil {
			return err
		}
	}
	return nil
}

func removeFiles(dataDir string, files []savedFile) {
	for _, f := range files {
		// Best-effort cleanup after a failed upload: there is a more useful
		// error to report already, and a leftover file is never referenced.
		_ = os.Remove(filepath.Join(dataDir, "attachments", f.stored))
	}
}

// OpenAttachment opens a stored attachment for reading.
func (c *Core) OpenAttachment(a store.Attachment) (*os.File, error) {
	if strings.ContainsAny(a.StoredAs, `/\.`) {
		return nil, fmt.Errorf("core: bad attachment name")
	}
	return os.Open(filepath.Join(c.DataDir, "attachments", a.StoredAs))
}
