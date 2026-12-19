package core

import (
	"strings"
	"testing"

	"github.com/nmnmcc/whm/internal/store"
)

// letter builds a message as a mail server hands it over.
func letter(from, subject, body string, headers ...string) string {
	h := append([]string{"From: " + from, "To: help@example.test", "Subject: " + subject, "Content-Type: text/plain; charset=utf-8"}, headers...)
	return strings.Join(h, "\r\n") + "\r\n\r\n" + body
}

func TestReceiveMail(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	depts, err := store.ListDepartments(e.ctx, e.c.DB)
	e.must(err)
	d := depts[0]
	d.Email = "help@example.test"
	_, err = store.SaveDepartment(e.ctx, e.c.DB, d)
	e.must(err)
	tickets := func() []store.TicketRow {
		rows, _, err := store.ListTickets(e.ctx, e.c.DB, store.TicketFilter{}, store.Page{})
		e.must(err)
		return rows
	}
	receive := func(m string) { t.Helper(); e.must(e.c.ReceiveMail(e.ctx, strings.NewReader(m))) }

	// A client writes, with a file and one of a kind that is not accepted.
	receive(strings.Join([]string{"From: Ada <ADA@example.com>", "To: Help <help@example.test>", "Subject: =?utf-8?q?Caf=C3=A9?= is down",
		"MIME-Version: 1.0", "Content-Type: multipart/mixed; boundary=x", "",
		"--x", "Content-Type: text/html; charset=iso-8859-1", "", "<p>It <b>does</b> not work \xe9</p><script>evil()</script>",
		"--x", "Content-Type: text/plain", "Content-Disposition: attachment; filename=\"../../log.txt\"", "", "line 1",
		"--x", "Content-Type: application/octet-stream", "Content-Disposition: attachment; filename=virus.exe", "", "MZ",
		"--x--", ""}, "\r\n"))
	rows := tickets()
	if len(rows) != 1 || rows[0].ClientID == nil || *rows[0].ClientID != cl.ID || rows[0].Subject != "Café is down" {
		t.Fatalf("tickets %+v", rows)
	}
	tk := rows[0].Ticket
	replies, err := store.TicketReplies(e.ctx, e.c.DB, tk.ID, true)
	e.must(err)
	if m := replies[0].Message; !strings.Contains(m, "not work é") || strings.Contains(m, "<") || strings.Contains(m, "evil") {
		t.Errorf("message %q", m)
	}
	files, err := store.TicketAttachments(e.ctx, e.c.DB, tk.ID)
	e.must(err)
	if len(files) != 1 || files[0].Filename != "log.txt" {
		t.Errorf("files %+v", files)
	}

	// Replies find their ticket by its number, but only from those in it.
	tag := "Re: [Ticket #" + tk.Mask + "] Café is down"
	receive(letter("ada@example.com", tag, "Still down"))
	receive(letter("eve@example.com", tag, "Please change the password"))
	replies, err = store.TicketReplies(e.ctx, e.c.DB, tk.ID, true)
	e.must(err)
	if len(replies) != 2 || replies[1].Message != "Still down" {
		t.Fatalf("replies %+v", replies)
	}
	if rows = tickets(); len(rows) != 2 {
		t.Fatalf("the stranger has no ticket of their own: %+v", rows)
	}

	// Machines get no answer, and unreadable or misdirected mail is refused.
	receive(letter("ada@example.com", "Out of office", "I am away", "Auto-Submitted: auto-replied"))
	receive(letter("list@example.com", "News", "Buy now", "Precedence: bulk"))
	if n := len(tickets()); n != 2 {
		t.Errorf("an automatic message opened a ticket: %d", n)
	}
	for _, m := range []string{
		strings.Replace(letter("ada@example.com", "Hi", "x"), "help@", "nobody@", 1),
		letter("", "Hi", "x"),
		"no headers at all",
	} {
		e.refused(e.c.ReceiveMail(e.ctx, strings.NewReader(m)), "")
	}
}
