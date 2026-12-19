package web

import (
	"errors"
	"slices"
	"strings"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/store"
)

func (s *Server) ticketAdminRoutes() {
	s.staff("GET /tickets", auth.PermSupport, s.adminTickets)
	s.staff("/tickets/new", auth.PermSupport, s.adminTicketNew)
	s.staff("GET /tickets/{id}", auth.PermSupport, s.adminTicket)
	s.staff("POST /tickets/{id}/reply", auth.PermSupport, s.adminTicketReply)
	s.staff("POST /tickets/{id}/update", auth.PermSupport, s.adminTicketUpdate)
	s.staff("POST /tickets/{id}/close", auth.PermSupport, func(c *reqCtx) error {
		t, err := c.staffTicket()
		if err != nil {
			return err
		}
		return c.do(s.core.CloseTicket(c, c.staff(), t.ID), urlf("/admin/tickets/%d", t.ID), "The ticket is closed.")
	})
	s.staff("GET /tickets/{id}/files/{file}", auth.PermSupport, func(c *reqCtx) error {
		t, err := c.staffTicket()
		if err != nil {
			return err
		}
		a, err := store.GetAttachment(c, s.core.DB, t.ID, c.id("file"))
		if err != nil {
			return err
		}
		return c.sendAttachment(a)
	})
}

func (c *reqCtx) staffTicketTable(rows []store.TicketRow) table {
	t := table{Cols: []string{"Subject", "Sender", "Department", "Assigned to", "Priority", "Last update", "Status"}, Empty: "There are no tickets."}
	for _, r := range rows {
		from := cell{Text: r.Name}
		if r.ClientName != nil && r.ClientID != nil {
			from = link(*r.ClientName, "/admin/clients/%d", *r.ClientID)
		}
		subject := r.Subject
		if r.Flagged {
			subject = "⚑ " + subject
		}
		who := ""
		if r.AssigneeName != nil {
			who = *r.AssigneeName
		}
		t.add(link(subject, "/admin/tickets/%d", r.ID), from, text(r.DepartmentName), text(who), badge(r.Priority), text(c.time(r.LastReplyAt)), badge(r.Status))
	}
	return t
}

var ticketStatuses = []string{"open", "answered", "customer_reply", "on_hold", "in_progress", "closed"}

// myDepartments lists the departments whose tickets the admin works on: the
// ones they are assigned to, or all if they are assigned to none.
func (c *reqCtx) myDepartments() ([]store.Department, []int64, error) {
	ids, err := store.AdminDepartments(c, c.s.core.DB, c.admin.ID)
	if err != nil {
		return nil, nil, err
	}
	ds, err := store.ListDepartments(c, c.s.core.DB)
	if len(ids) > 0 {
		ds = slices.DeleteFunc(ds, func(d store.Department) bool { return !slices.Contains(ids, d.ID) })
	}
	return ds, ids, err
}

func departmentOptions(ds []store.Department, none string) []option {
	return refOptions(ds, none, func(d store.Department) (int64, string) { return d.ID, d.Name })
}

func (s *Server) adminTickets(c *reqCtx) error {
	pg, n := c.paged()
	ds, ids, err := c.myDepartments()
	if err != nil {
		return err
	}
	f := store.TicketFilter{Status: "active", DepartmentID: c.queryInt("department"), Departments: ids, Search: c.query("q")}
	if c.r.URL.Query().Has("status") {
		f.Status = c.query("status")
	}
	if c.query("who") == "me" {
		f.AssignedTo = c.admin.ID
	}
	rows, total, err := store.ListTickets(c, s.core.DB, f, pg)
	if err != nil {
		return err
	}
	statuses := append([]option{{Value: "active", Label: "Not closed"}, {Label: "All"}}, choices(ticketStatuses...)...)
	return c.showList("Tickets", listPage{Table: c.staffTicketTable(rows), Pager: c.pager(n, total),
		Filters: []*field{c.filter("search", "q", "Subject, number or address"), c.filter("select", "status", "Status", statuses...),
			c.filter("select", "department", "Department", departmentOptions(ds, "All")...),
			c.filter("select", "who", "Assigned to", option{Label: "Anyone"}, option{Value: "me", Label: "Me"})}})
}

// staffTicket loads the ticket of the page if it is in a department the
// admin works in.
func (c *reqCtx) staffTicket() (store.Ticket, error) {
	t, err := store.GetTicket(c, c.s.core.DB, c.id("id"))
	if err != nil {
		return t, err
	}
	_, ids, err := c.myDepartments()
	if err != nil {
		return t, err
	}
	if len(ids) > 0 && !slices.Contains(ids, t.DepartmentID) {
		return t, core.ErrNotFound
	}
	return t, nil
}

type staffThread struct {
	thread
	Client    *store.Client
	Service   *store.ServiceRow
	Form      *form
	Canned    []store.PredefinedReply
	Statuses  []option
	OtherOpen table
}

// ticketUpdate is an edit that changes nothing yet.
func ticketUpdate(t store.Ticket) core.TicketUpdate {
	u := core.TicketUpdate{ID: t.ID, DepartmentID: t.DepartmentID, Status: t.Status, Priority: t.Priority, Flagged: t.Flagged}
	if t.AssignedTo != nil {
		u.AssignedTo = *t.AssignedTo
	}
	return u
}

// ticketForm edits how a ticket is filed.
func (c *reqCtx) ticketForm(t store.Ticket, u *core.TicketUpdate) (*form, error) {
	*u = ticketUpdate(t)
	ds, err := store.ListDepartments(c, c.s.core.DB)
	if err != nil {
		return nil, err
	}
	as, err := store.ListAdmins(c, c.s.core.DB)
	if err != nil {
		return nil, err
	}
	as = slices.DeleteFunc(as, func(a store.Admin) bool { return a.Disabled && a.ID != u.AssignedTo })
	f := c.form("Save")
	f.Action = urlf("/admin/tickets/%d/update", t.ID)
	f.Ref("department", "Department", &u.DepartmentID, departmentOptions(ds, ""))
	f.Ref("assigned_to", "Assigned to", &u.AssignedTo, refOptions(as, "Nobody", func(a store.Admin) (int64, string) { return a.ID, a.Name }))
	f.Select("status", "Status", &u.Status, choices(ticketStatuses...))
	f.Select("priority", "Priority", &u.Priority, choices("low", "medium", "high"))
	f.Bool("flagged", "Flagged", &u.Flagged)
	return f, nil
}

func (s *Server) adminTicket(c *reqCtx) error {
	t, err := c.staffTicket()
	if err != nil {
		return err
	}
	th, err := c.thread(t, true)
	if err != nil {
		return err
	}
	d := staffThread{thread: th, Statuses: append([]option{{Label: "Answered"}}, choices("in_progress", "on_hold", "closed")...)}
	if t.ClientID != nil {
		cl, err := store.GetClient(c, s.core.DB, *t.ClientID)
		if err != nil {
			return err
		}
		d.Client = &cl
		rows, _, err := store.ListTickets(c, s.core.DB, store.TicketFilter{ClientID: cl.ID, Status: "active"}, store.Page{Limit: 10})
		if err != nil {
			return err
		}
		d.OtherOpen = c.staffTicketTable(slices.DeleteFunc(rows, func(r store.TicketRow) bool { return r.ID == t.ID }))
	}
	if t.ServiceID != nil {
		svc, err := store.GetService(c, s.core.DB, *t.ServiceID)
		if err != nil {
			return err
		}
		p, err := store.GetProduct(c, s.core.DB, svc.ProductID)
		if err != nil {
			return err
		}
		d.Service = &store.ServiceRow{Service: svc, ProductName: p.Name}
	}
	if d.Canned, err = store.ListPredefinedReplies(c, s.core.DB); err != nil {
		return err
	}
	var u core.TicketUpdate
	if d.Form, err = c.ticketForm(t, &u); err != nil {
		return err
	}
	return c.render(t.Subject, staffTicketPage(c, d))
}

func (s *Server) adminTicketUpdate(c *reqCtx) error {
	t, err := c.staffTicket()
	if err != nil {
		return err
	}
	var u core.TicketUpdate
	f, err := c.ticketForm(t, &u)
	if err != nil {
		return err
	}
	if !f.Valid() {
		return core.Userf("one of the values is not allowed")
	}
	if err := s.core.UpdateTicket(c, c.staff(), u); err != nil {
		return c.do(err, urlf("/admin/tickets/%d", t.ID), "")
	}
	c.flash("Saved.")
	// Moved to a department the admin does not work in: nothing to go back to.
	if _, err := c.staffTicket(); errors.Is(err, core.ErrNotFound) {
		return c.redirect("/admin/tickets")
	}
	return c.redirect("/admin/tickets/%d", t.ID)
}

func (s *Server) adminTicketReply(c *reqCtx) error {
	t, err := c.staffTicket()
	if err != nil {
		return err
	}
	ups, done, err := c.uploads()
	defer done()
	if err != nil {
		return err
	}
	in := core.ReplyInput{TicketID: t.ID, AdminID: c.admin.ID, Message: c.r.PostFormValue("message"), Internal: c.r.PostFormValue("internal") != "", Uploads: ups}
	if st := c.r.PostFormValue("status"); slices.Contains(ticketStatuses, st) {
		in.Status = st
	}
	msg := "Your reply has been sent."
	if in.Internal {
		msg = "The note has been saved."
	}
	return c.do(s.core.ReplyTicket(c, c.staff(), in), urlf("/admin/tickets/%d", t.ID), msg)
}

func (s *Server) adminTicketNew(c *reqCtx) error {
	ds, _, err := c.myDepartments()
	if err != nil {
		return err
	}
	ups, done, err := c.uploads()
	defer done()
	if err != nil {
		return err
	}
	in := core.OpenTicketInput{ClientID: c.queryInt("client"), Priority: "medium", ByAdmin: c.admin.ID, Uploads: ups}
	if len(ds) > 0 {
		in.DepartmentID = ds[0].ID
	}
	f := c.form("Send")
	if in.ClientID != 0 {
		cl, err := store.GetClient(c, s.core.DB, in.ClientID)
		if err != nil {
			return err
		}
		f.Intro = c.T("To %s <%s>.", cl.Name(), cl.Email)
	} else {
		f.Text("name", "Name", &in.Name).Req()
		f.Email("email", "E-mail address", &in.Email).Req()
	}
	f.Ref("department", "Department", &in.DepartmentID, departmentOptions(ds, ""))
	f.Select("priority", "Priority", &in.Priority, choices("low", "medium", "high"))
	f.Text("subject", "Subject", &in.Subject).Req()
	f.Area("message", "Message", &in.Message).Req()
	if f.Valid() {
		t, err := s.core.OpenTicket(c, c.staff(), in)
		if err == nil {
			return c.redirect("/admin/tickets/%d", t.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.render("Open a ticket", newTicketPage(c, f))
}

// contentRoutes registers what the public reads, and canned answers.
func (s *Server) contentRoutes() {
	const section = "/content"
	s.section(section, "Content")
	pool := s.core.DB

	manage(s, records[store.Announcement]{section: section, path: "/content/announcements", perm: auth.PermContent,
		title: "Announcements", one: "announcement", about: "News on the start page.",
		cols: []string{"Title", "Published", "Visible"},
		list: func(c *reqCtx) ([]store.Announcement, error) { return store.ListAnnouncements(c, pool, true, 500) },
		key:  func(v store.Announcement) string { return idKey(v.ID) },
		row: func(c *reqCtx, v store.Announcement) []cell {
			return []cell{text(v.Title), text(c.time(v.PublishedAt)), yes(v.Published && !v.PublishedAt.After(s.core.Now()))}
		},
		blank: func(*reqCtx) store.Announcement {
			return store.Announcement{Published: true, PublishedAt: s.core.Now()}
		},
		fields: func(_ *reqCtx, f *form, v *store.Announcement) error {
			f.Text("title", "Title", &v.Title).Req()
			f.Area("body", "Text", &v.Body).Req().Hint("You can use Markdown.")
			f.Bool("published", "Published", &v.Published)
			f.Moment("published_at", "Visible from", &v.PublishedAt)
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.Announcement) (err error) {
			*v, err = store.SaveAnnouncement(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.Announcement) error { return store.DeleteAnnouncement(c, q, v.ID) },
	})

	manage(s, records[store.KBCategory]{section: section, path: "/content/categories", perm: auth.PermContent,
		title: "Help categories", one: "help category", about: "Sections of the knowledge base.",
		cols:  []string{"Name", "Hidden"},
		list:  func(c *reqCtx) ([]store.KBCategory, error) { return store.ListKBCategories(c, pool) },
		key:   func(v store.KBCategory) string { return idKey(v.ID) },
		row:   func(c *reqCtx, v store.KBCategory) []cell { return []cell{text(v.Name), yes(v.Hidden)} },
		blank: func(*reqCtx) store.KBCategory { return store.KBCategory{} },
		fields: func(c *reqCtx, f *form, v *store.KBCategory) error {
			all, err := store.ListKBCategories(c, pool)
			if err != nil {
				return err
			}
			all = slices.DeleteFunc(all, func(k store.KBCategory) bool { return k.ID == v.ID })
			f.Text("name", "Name", &v.Name).Req()
			f.OptRef("parent", "Inside", &v.Parent, refOptions(all, "Top level", func(k store.KBCategory) (int64, string) { return k.ID, k.Name }))
			f.Bool("hidden", "Hidden", &v.Hidden)
			number(f, "sort", "Position", &v.Sort)
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.KBCategory) (err error) {
			*v, err = store.SaveKBCategory(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.KBCategory) error { return store.DeleteKBCategory(c, q, v.ID) },
	})

	manage(s, records[store.KBArticle]{section: section, path: "/content/articles", perm: auth.PermContent,
		title: "Help articles", one: "help article", about: "Answers clients can find themselves.",
		cols: []string{"Title", "Views", "Helpful", "Hidden"},
		list: func(c *reqCtx) ([]store.KBArticle, error) { return store.ListKBArticles(c, pool, 0, true) },
		key:  func(v store.KBArticle) string { return idKey(v.ID) },
		row: func(c *reqCtx, v store.KBArticle) []cell {
			return []cell{text(v.Title), num(v.Views), num(v.Useful), yes(v.Hidden)}
		},
		blank: func(*reqCtx) store.KBArticle { return store.KBArticle{} },
		fields: func(c *reqCtx, f *form, v *store.KBArticle) error {
			cats, err := store.ListKBCategories(c, pool)
			if err != nil {
				return err
			}
			if v.CategoryID == 0 && len(cats) > 0 {
				v.CategoryID = cats[0].ID
			}
			f.Text("title", "Title", &v.Title).Req()
			f.Ref("category", "Category", &v.CategoryID, refOptions(cats, "", func(k store.KBCategory) (int64, string) { return k.ID, k.Name }))
			f.Area("body", "Text", &v.Body).Req().Hint("You can use Markdown.")
			f.Lines("tags", "Tags", &v.Tags)
			f.Bool("hidden", "Hidden", &v.Hidden)
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.KBArticle) (err error) {
			if v.CategoryID == 0 {
				return core.Userf("add a category first")
			}
			*v, err = store.SaveKBArticle(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.KBArticle) error { return store.DeleteKBArticle(c, q, v.ID) },
	})

	manage(s, records[store.NetworkIssue]{section: section, path: "/content/issues", perm: auth.PermContent,
		title: "Network status", one: "network issue", about: "Outages and maintenance shown on the status page.",
		cols: []string{"Title", "Kind", "From", "Status"},
		list: func(c *reqCtx) ([]store.NetworkIssue, error) { return store.ListNetworkIssues(c, pool, true) },
		key:  func(v store.NetworkIssue) string { return idKey(v.ID) },
		row: func(c *reqCtx, v store.NetworkIssue) []cell {
			return []cell{text(v.Title), text(c.T(humanise(v.Kind))), text(c.time(v.StartsAt)), badge(v.Status)}
		},
		blank: func(*reqCtx) store.NetworkIssue {
			return store.NetworkIssue{Kind: "outage", Priority: "medium", Status: "investigating", StartsAt: s.core.Now()}
		},
		fields: func(c *reqCtx, f *form, v *store.NetworkIssue) error {
			servers, err := c.serverOptions("Not a particular one")
			if err != nil {
				return err
			}
			f.Text("title", "Title", &v.Title).Req()
			f.Area("body", "Text", &v.Body).Req().Hint("You can use Markdown.")
			f.Select("kind", "Kind", &v.Kind, choices("outage", "maintenance", "other"))
			f.Select("status", "Status", &v.Status, choices("scheduled", "reported", "investigating", "in_progress", "resolved"))
			f.Select("priority", "Priority", &v.Priority, choices("low", "medium", "high"))
			f.OptRef("server", "Server", &v.ServerID, servers)
			f.Moment("starts_at", "From", &v.StartsAt)
			f.Time("ends_at", "Until", &v.EndsAt)
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.NetworkIssue) (err error) {
			*v, err = store.SaveNetworkIssue(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.NetworkIssue) error { return store.DeleteNetworkIssue(c, q, v.ID) },
	})

	manage(s, records[store.PredefinedReply]{section: section, path: "/content/replies", perm: auth.PermSupport,
		title: "Predefined replies", one: "predefined reply", about: "Answers to insert into tickets.",
		cols: []string{"Name", "Text"},
		list: func(c *reqCtx) ([]store.PredefinedReply, error) { return store.ListPredefinedReplies(c, pool) },
		key:  func(v store.PredefinedReply) string { return idKey(v.ID) },
		row: func(c *reqCtx, v store.PredefinedReply) []cell {
			first, _, _ := strings.Cut(v.Message, "\n")
			return []cell{text(v.Name), text(first)}
		},
		blank: func(*reqCtx) store.PredefinedReply { return store.PredefinedReply{} },
		fields: func(_ *reqCtx, f *form, v *store.PredefinedReply) error {
			f.Text("name", "Name", &v.Name).Req()
			f.Area("message", "Message", &v.Message).Req()
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.PredefinedReply) (err error) {
			*v, err = store.SavePredefinedReply(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.PredefinedReply) error { return store.DeletePredefinedReply(c, q, v.ID) },
	})
}
