package web

import (
	"crypto/subtle"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/store"
)

func (s *Server) tickets(c *reqCtx) error {
	pg, n := c.paged()
	rows, total, err := store.ListTickets(c, s.core.DB, store.TicketFilter{ClientID: c.client.ID}, pg)
	if err != nil {
		return err
	}
	return c.showList("Support", listPage{Actions: []cell{{Text: "Open a ticket", Href: "/tickets/new"}},
		Table: ticketTable(c, rows), Pager: c.pager(n, total)})
}

func ticketTable(c *reqCtx, rows []store.TicketRow) table {
	t := table{Cols: []string{"Subject", "Department", "Last update", "Status"}, Empty: "You have no tickets."}
	for _, r := range rows {
		t.add(link(r.Subject, "/tickets/%s", r.Mask), text(r.DepartmentName), text(c.time(r.LastReplyAt)), badge(r.Status))
	}
	return t
}

// uploads reads the files attached to a message.
func (c *reqCtx) uploads() ([]core.Upload, func(), error) {
	if err := c.r.ParseMultipartForm(4 << 20); err != nil && !errors.Is(err, http.ErrNotMultipart) {
		return nil, func() {}, err
	}
	var out []core.Upload
	var open []io.Closer
	done := func() {
		for _, f := range open {
			_ = f.Close() // opened for reading: nothing can be lost
		}
		if c.r.MultipartForm != nil {
			_ = c.r.MultipartForm.RemoveAll() // temporary files; the system cleans up what is left
		}
	}
	if c.r.MultipartForm == nil {
		return nil, done, nil
	}
	for _, fh := range c.r.MultipartForm.File["files"] {
		f, err := fh.Open()
		if err != nil {
			return nil, done, err
		}
		open = append(open, f)
		out = append(out, core.Upload{Name: fh.Filename, Mime: fh.Header.Get("Content-Type"), Body: f})
	}
	return out, done, nil
}

func (s *Server) ticketNew(c *reqCtx) error {
	if c.client != nil && !c.may("support") {
		return core.ErrForbidden
	}
	depts, err := store.ListDepartments(c, s.core.DB)
	if err != nil {
		return err
	}
	ups, done, err := c.uploads()
	defer done()
	if err != nil {
		return err
	}
	in := core.OpenTicketInput{Priority: "medium", Uploads: ups, ServiceID: c.formInt("service")}
	var opts []option
	for _, d := range depts {
		if !d.Hidden && (c.client != nil || !d.ClientsOnly) {
			opts = append(opts, option{Value: itoa(d.ID), Label: d.Name})
		}
	}
	if len(opts) > 0 {
		in.DepartmentID, _ = strconv.ParseInt(opts[0].Value, 10, 64)
	}
	f := c.form("Send")
	if c.client == nil {
		f.Text("name", "Your name", &in.Name).Req().Complete("name")
		f.Email("email", "E-mail address", &in.Email).Req().Complete("email")
	}
	f.Ref("department", "Department", &in.DepartmentID, opts)
	if c.client != nil {
		svcs, _, err := store.ListServices(c, s.core.DB, store.ServiceFilter{ClientID: c.client.ID}, store.Page{Limit: 200})
		if err != nil {
			return err
		}
		f.Ref("service", "About which service?", &in.ServiceID, refOptions(svcs, "None in particular", func(r store.ServiceRow) (int64, string) {
			return r.ID, strings.TrimSpace(r.ProductName + " " + r.Domain)
		}))
	}
	f.Select("priority", "Priority", &in.Priority, choices("low", "medium", "high"))
	f.Text("subject", "Subject", &in.Subject).Req()
	f.Area("message", "Message", &in.Message).Req()
	if f.Valid() {
		if c.client != nil {
			in.ClientID = c.client.ID
			if c.contact != nil {
				in.ContactID = c.contact.ID
			}
		} else if !s.logins.allow(c.ip()) {
			return errTooMany
		}
		t, err := s.core.OpenTicket(c, c.actor(), in)
		if err == nil {
			c.flash("We have received your message and will answer as soon as we can.")
			if c.client == nil {
				return c.redirect("%s", ticketURL(t))
			}
			return c.redirect("/tickets/%s", t.Mask)
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.render("Open a ticket", newTicketPage(c, f))
}

// ownTicket loads a ticket for its client, or for a guest holding the key
// from the link they were mailed.
func (c *reqCtx) ownTicket() (store.Ticket, error) {
	t, err := store.GetTicketByMask(c, c.s.core.DB, c.r.PathValue("mask"))
	if err != nil {
		return t, err
	}
	if c.client != nil && t.ClientID != nil && *t.ClientID == c.client.ID && c.may("support") {
		return t, nil
	}
	key := c.r.URL.Query().Get("key")
	if t.ClientID == nil && subtle.ConstantTimeCompare([]byte(key), []byte(t.AccessKey)) == 1 {
		return t, nil
	}
	if t.ClientID != nil && c.client == nil {
		return t, errNeedLogin
	}
	return t, core.ErrNotFound
}

// ticketURL is where the one who opened a ticket reads it.
func ticketURL(t store.Ticket) string {
	if t.ClientID == nil {
		return urlf("/tickets/%s?key=%s", t.Mask, t.AccessKey)
	}
	return urlf("/tickets/%s", t.Mask)
}

// thread is a ticket with its messages, as the client and staff see it.
type thread struct {
	Ticket  store.Ticket
	Dept    string
	Replies []store.TicketReplyRow
	Files   []store.Attachment
	Base    string // path the ticket's actions live under
	Key     string // guest access key as a query string
	CanRate bool
}

// attached lists the files sent with a reply.
func (th thread) attached(reply int64) []store.Attachment {
	var out []store.Attachment
	for _, f := range th.Files {
		if f.ReplyID != nil && *f.ReplyID == reply {
			out = append(out, f)
		}
	}
	return out
}

func (c *reqCtx) thread(t store.Ticket, staff bool) (thread, error) {
	th := thread{Ticket: t, Base: "/tickets/" + t.Mask, CanRate: !staff}
	if staff {
		th.Base = "/admin/tickets/" + itoa(t.ID)
	} else if t.ClientID == nil {
		th.Key = "?key=" + t.AccessKey
	}
	d, err := store.GetDepartment(c, c.s.core.DB, t.DepartmentID)
	if err != nil {
		return th, err
	}
	th.Dept = d.Name
	if th.Replies, err = store.TicketReplies(c, c.s.core.DB, t.ID, staff); err != nil {
		return th, err
	}
	th.Files, err = store.TicketAttachments(c, c.s.core.DB, t.ID)
	if !staff {
		// A file on a staff note is as private as the note.
		shown := map[int64]bool{}
		for _, r := range th.Replies {
			shown[r.ID] = true
		}
		files := th.Files[:0]
		for _, f := range th.Files {
			if f.ReplyID != nil && shown[*f.ReplyID] {
				files = append(files, f)
			}
		}
		th.Files = files
	}
	return th, err
}

func (s *Server) ticket(c *reqCtx) error {
	t, err := c.ownTicket()
	if err != nil {
		return err
	}
	th, err := c.thread(t, false)
	if err != nil {
		return err
	}
	return c.render(t.Subject, ticketPage(c, th))
}

func (s *Server) ticketReply(c *reqCtx) error {
	t, err := c.ownTicket()
	if err != nil {
		return err
	}
	ups, done, err := c.uploads()
	defer done()
	if err != nil {
		return err
	}
	in := core.ReplyInput{TicketID: t.ID, Message: c.r.PostFormValue("message"), Uploads: ups}
	if t.ClientID != nil {
		in.ClientID = c.client.ID
		if c.contact != nil {
			in.ContactID = c.contact.ID
		}
	}
	return c.do(s.core.ReplyTicket(c, c.actor(), in), ticketURL(t), "Your reply has been sent.")
}

func (s *Server) ticketClose(c *reqCtx) error {
	t, err := c.ownTicket()
	if err != nil {
		return err
	}
	return c.do(s.core.CloseTicket(c, c.actor(), t.ID), ticketURL(t), "The ticket is closed. Reply to open it again.")
}

func (s *Server) ticketRate(c *reqCtx) error {
	t, err := c.ownTicket()
	if err != nil {
		return err
	}
	n := c.formInt("rating")
	if n < 1 || n > 5 {
		return core.Userf("a rating is a number from 1 to 5")
	}
	return c.do(store.RateReply(c, s.core.DB, t.ID, c.formInt("reply"), int16(n)), ticketURL(t), "Thank you for your feedback.")
}

func (s *Server) ticketFile(c *reqCtx) error {
	t, err := c.ownTicket()
	if err != nil {
		return err
	}
	th, err := c.thread(t, false)
	if err != nil {
		return err
	}
	for _, f := range th.Files {
		if f.ID == c.id("file") {
			return c.sendAttachment(f)
		}
	}
	return core.ErrNotFound
}

// sendAttachment sends an uploaded file. Whatever its type, the browser is
// told to save it, not to show it on this site's origin.
func (c *reqCtx) sendAttachment(a store.Attachment) error {
	f, err := c.s.core.OpenAttachment(a)
	if err != nil {
		return err
	}
	defer f.Close()
	h := c.w.Header()
	h.Set("Content-Type", "application/octet-stream")
	h.Set("Content-Disposition", contentDisposition("attachment", a.Filename))
	http.ServeContent(c.w, c.r, "", a.CreatedAt, f)
	return nil
}

func (s *Server) announcement(c *reqCtx) error {
	a, err := store.GetAnnouncement(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	if !a.Published || a.PublishedAt.After(s.core.Now()) {
		return core.ErrNotFound
	}
	return c.render(a.Title, articlePage(c, a.Body, a.PublishedAt, nil))
}

type helpView struct {
	Query      string
	Found      []store.KBArticle // when searching
	Categories []store.KBCategory
	Articles   map[int64][]store.KBArticle // by category
}

func (s *Server) helpIndex(c *reqCtx) error {
	d := helpView{Query: strings.TrimSpace(c.r.URL.Query().Get("q")), Articles: map[int64][]store.KBArticle{}}
	var err error
	if d.Query != "" {
		d.Found, err = store.SearchKB(c, s.core.DB, d.Query)
		if err != nil {
			return err
		}
		return c.render("Help", helpPage(c, d))
	}
	if d.Categories, err = visibleCategories(c); err != nil {
		return err
	}
	arts, err := store.ListKBArticles(c, s.core.DB, 0, false)
	if err != nil {
		return err
	}
	for _, a := range arts {
		d.Articles[a.CategoryID] = append(d.Articles[a.CategoryID], a)
	}
	return c.render("Help", helpPage(c, d))
}

// visibleCategories leaves out hidden categories and everything below them.
func visibleCategories(c *reqCtx) ([]store.KBCategory, error) {
	all, err := store.ListKBCategories(c, c.s.core.DB)
	byID := map[int64]store.KBCategory{}
	for _, k := range all {
		byID[k.ID] = k
	}
	var out []store.KBCategory
	for _, k := range all {
		hidden := k.Hidden
		for p, depth := k.Parent, 0; p != nil && !hidden && depth < 20; depth++ {
			hidden, p = byID[*p].Hidden, byID[*p].Parent
		}
		if !hidden {
			out = append(out, k)
		}
	}
	return out, err
}

func (s *Server) helpArticle(c *reqCtx) error {
	a, err := store.GetKBArticle(c, s.core.DB, c.id("id"), true)
	if err != nil {
		return err
	}
	if a.Hidden {
		return core.ErrNotFound
	}
	return c.render(a.Title, articlePage(c, a.Body, a.UpdatedAt, &a))
}

func (s *Server) helpUseful(c *reqCtx) error {
	if err := store.VoteKBArticle(c, s.core.DB, c.id("id")); err != nil {
		return err
	}
	c.flash("Thank you for your feedback.")
	return c.back("/help")
}

func (s *Server) status(c *reqCtx) error {
	issues, err := store.ListNetworkIssues(c, s.core.DB, true)
	if err != nil {
		return err
	}
	return c.render("Status", statusPage(c, issues))
}
