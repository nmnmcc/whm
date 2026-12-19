package web

import (
	"bytes"
	"slices"
	"strconv"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/report"
	"github.com/nmnmcc/whm/internal/store"
)

func (s *Server) reportRoutes() {
	s.section("/reports", "Reports")
	for _, r := range report.All {
		s.addEntry("/reports", entry{auth.PermReports, "/admin/reports/" + r.Name, r.Title, r.About})
	}
	s.staff("GET /reports/{name}", auth.PermReports, s.adminReport)

	s.section("/logs", "Logs")
	s.addEntry("/logs", entry{auth.PermLogs, "/admin/logs/activity", "Activity", "Who did what."})
	s.addEntry("/logs", entry{auth.PermLogs, "/admin/logs/emails", "Messages", "Every message sent, or not."})
	s.addEntry("/logs", entry{auth.PermLogs, "/admin/logs/modules", "Module calls", "What servers, registrars and processors were asked and answered."})
	s.addEntry("/logs", entry{auth.PermLogs, "/admin/logs/jobs", "Failed jobs", "Background work that did not succeed."})
	s.staff("GET /logs/activity", auth.PermLogs, func(c *reqCtx) error {
		pg, n := c.paged()
		as, err := store.ListActivity(c, s.core.DB, c.queryInt("client"), pg)
		if err != nil {
			return err
		}
		return c.showList("Activity", listPage{Table: c.activityTable(as), Pager: c.openPager(n, len(as))})
	})
	s.staff("GET /logs/emails", auth.PermLogs, func(c *reqCtx) error {
		pg, n := c.paged()
		es, err := store.ListEmailLog(c, s.core.DB, 0, pg)
		if err != nil {
			return err
		}
		return c.showList("Messages", listPage{Table: c.emailTable(es), Pager: c.openPager(n, len(es))})
	})
	s.staff("GET /emails/{id}", "", func(c *reqCtx) error {
		e, err := store.GetEmailLog(c, s.core.DB, c.id("id"))
		if err != nil {
			return err
		}
		if !c.can(auth.PermLogs) && (e.ClientID == nil || !c.can(auth.PermClients)) {
			return core.ErrForbidden
		}
		return c.render(e.Subject, emailPage(c, e))
	})
	s.staff("GET /logs/modules", auth.PermLogs, func(c *reqCtx) error {
		pg, n := c.paged()
		ms, err := store.ListModuleLog(c, s.core.DB, pg)
		if err != nil {
			return err
		}
		return c.render("Module calls", moduleLogPage(c, ms, c.openPager(n, len(ms))))
	})
	s.staff("GET /logs/jobs", auth.PermLogs, s.adminJobs)
	s.staff("POST /logs/jobs/daily", auth.PermSettings, func(c *reqCtx) error {
		err := s.core.RunDailyNow(c)
		if err == nil {
			s.core.Audit(c, c.staff(), 0, "Started the daily run by hand")
		}
		return c.do(err, "/admin/logs/jobs", "The daily run has been started.")
	})
	s.staff("POST /logs/jobs/{id}/retry", auth.PermSettings, func(c *reqCtx) error {
		return c.do(s.core.RetryJob(c, c.staff(), c.id("id")), "/admin/logs/jobs", "The job will run again in a moment.")
	})
	s.staff("POST /logs/jobs/{id}/drop", auth.PermSettings, func(c *reqCtx) error {
		return c.do(s.core.DropJob(c, c.staff(), c.id("id")), "/admin/logs/jobs", "The job has been dropped.")
	})
}

func (s *Server) adminJobs(c *reqCtx) error {
	js, err := s.core.FailedJobs(c)
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Job", "About", "Problem", "Failed", "Attempts", "Next attempt", "", ""}, Empty: "Everything has succeeded."}
	for _, j := range js {
		row := []cell{text(c.T(humanise(j.Kind))), text(j.Subject), text(j.Error), text(c.time(j.FailedAt)),
			num(strconv.Itoa(j.Attempt) + " / " + strconv.Itoa(j.Max)), text(c.timep(j.NextRetry))}
		if c.can(auth.PermSettings) {
			row = append(row, button("Try again", "/admin/logs/jobs/%d/retry", j.ID), button("Drop", "/admin/logs/jobs/%d/drop", j.ID))
		}
		t.add(row...)
	}
	p := listPage{Table: t, Intro: "Failed work is tried again by itself at growing intervals. Work without a next attempt has been given up."}
	if c.can(auth.PermSettings) {
		p.Actions = []cell{button("Run the daily billing now", "/admin/logs/jobs/daily")}
	}
	return c.showList("Failed jobs", p)
}

type reportView struct {
	Report      report.Report
	From, Until date.Date
	Table       table
	CSV         string
}

// queryDate reads a date from the address, or returns def.
func (c *reqCtx) queryDate(name string, def date.Date) date.Date {
	if d, err := date.Parse(c.query(name)); err == nil {
		return d
	}
	return def
}

// reportPeriod is the first and last day asked for; by default a year up
// to today, starting with a full month.
func (c *reqCtx) reportPeriod() (from, until date.Date) {
	until = c.queryDate("until", c.s.core.Today())
	first := until.AddMonths(-11, 1)
	first.Day = 1
	return c.queryDate("from", first), until
}

func (s *Server) adminReport(c *reqCtx) error {
	r, ok := report.Find(c.r.PathValue("name"))
	if !ok {
		return core.ErrNotFound
	}
	d := reportView{Report: r}
	d.From, d.Until = c.reportPeriod()
	rows, err := r.Run(c, s.core.DB, d.From, d.Until.AddDays(1), s.core.Settings().Timezone)
	if err != nil {
		return err
	}
	if c.query("format") == "csv" {
		var b bytes.Buffer
		if err := report.WriteCSV(&b, r.Cols, rows); err != nil {
			return err
		}
		return c.download(r.Name+"-"+d.Until.String()+".csv", "text/csv; charset=utf-8", b.Bytes())
	}
	d.CSV = urlf("/admin/reports/%s?from=%s&until=%s&format=csv", r.Name, d.From, d.Until)
	d.Table = table{Cols: r.Cols, Empty: "There is nothing to report for this period."}
	for _, row := range rows {
		cells := make([]cell, len(row))
		for i, v := range row {
			_, err := strconv.ParseInt(v, 10, 64)
			cells[i] = cell{Text: v, Num: err == nil || slices.Contains(r.Money, r.Cols[i])}
		}
		d.Table.add(cells...)
	}
	return c.render(r.Title, reportPage(c, d))
}
