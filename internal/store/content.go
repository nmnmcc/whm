package store

import (
	"context"

	"github.com/nmnmcc/whm/internal/db"
)

// ListAnnouncements returns announcements, newest first; only published
// ones unless all.
func ListAnnouncements(ctx context.Context, q db.Q, all_ bool, limit int) ([]Announcement, error) {
	return all[Announcement](ctx, q, `SELECT * FROM announcements WHERE $1 OR (published AND published_at <= now())
		ORDER BY published_at DESC LIMIT $2`, all_, limit)
}

// GetAnnouncement loads an announcement.
func GetAnnouncement(ctx context.Context, q db.Q, id int64) (Announcement, error) {
	return one[Announcement](ctx, q, `SELECT * FROM announcements WHERE id=$1`, id)
}

// SaveAnnouncement inserts or updates an announcement.
func SaveAnnouncement(ctx context.Context, q db.Q, a Announcement) (Announcement, error) {
	if a.ID == 0 {
		return one[Announcement](ctx, q, `INSERT INTO announcements (title, body, published, published_at) VALUES ($1,$2,$3,$4) RETURNING *`,
			a.Title, a.Body, a.Published, a.PublishedAt)
	}
	return one[Announcement](ctx, q, `UPDATE announcements SET title=$2, body=$3, published=$4, published_at=$5 WHERE id=$1 RETURNING *`,
		a.ID, a.Title, a.Body, a.Published, a.PublishedAt)
}

// DeleteAnnouncement removes an announcement.
func DeleteAnnouncement(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM announcements WHERE id=$1`, id)
}

// ListKBCategories returns all categories.
func ListKBCategories(ctx context.Context, q db.Q) ([]KBCategory, error) {
	return all[KBCategory](ctx, q, `SELECT * FROM kb_categories ORDER BY sort, name`)
}

// SaveKBCategory inserts or updates a category.
func SaveKBCategory(ctx context.Context, q db.Q, c KBCategory) (KBCategory, error) {
	if c.ID == 0 {
		return one[KBCategory](ctx, q, `INSERT INTO kb_categories (parent, name, hidden, sort) VALUES ($1,$2,$3,$4) RETURNING *`,
			c.Parent, c.Name, c.Hidden, c.Sort)
	}
	return one[KBCategory](ctx, q, `UPDATE kb_categories SET parent=$2, name=$3, hidden=$4, sort=$5 WHERE id=$1 RETURNING *`,
		c.ID, c.Parent, c.Name, c.Hidden, c.Sort)
}

// DeleteKBCategory removes a category and its articles.
func DeleteKBCategory(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM kb_categories WHERE id=$1`, id)
}

const kbCols = `id, category_id, title, body, tags, views, useful, hidden, updated_at`

// ListKBArticles returns a category's articles (all when categoryID is 0).
func ListKBArticles(ctx context.Context, q db.Q, categoryID int64, withHidden bool) ([]KBArticle, error) {
	return all[KBArticle](ctx, q, `SELECT `+kbCols+` FROM kb_articles WHERE ($1 = 0 OR category_id=$1) AND ($2 OR NOT hidden)
		ORDER BY title`, categoryID, withHidden)
}

// SearchKB runs a full-text search over visible articles.
func SearchKB(ctx context.Context, q db.Q, query string) ([]KBArticle, error) {
	return all[KBArticle](ctx, q, `SELECT `+kbCols+` FROM kb_articles WHERE NOT hidden AND search @@ websearch_to_tsquery('simple', $1)
		ORDER BY ts_rank(search, websearch_to_tsquery('simple', $1)) DESC LIMIT 50`, query)
}

// GetKBArticle loads an article and, if count, records a view.
func GetKBArticle(ctx context.Context, q db.Q, id int64, count bool) (KBArticle, error) {
	if count {
		return one[KBArticle](ctx, q, `UPDATE kb_articles SET views=views+1 WHERE id=$1 RETURNING `+kbCols, id)
	}
	return one[KBArticle](ctx, q, `SELECT `+kbCols+` FROM kb_articles WHERE id=$1`, id)
}

// VoteKBArticle records that an article was useful.
func VoteKBArticle(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `UPDATE kb_articles SET useful=useful+1 WHERE id=$1`, id)
}

// SaveKBArticle inserts or updates an article.
func SaveKBArticle(ctx context.Context, q db.Q, a KBArticle) (KBArticle, error) {
	if a.Tags == nil {
		a.Tags = []string{}
	}
	if a.ID == 0 {
		return one[KBArticle](ctx, q, `INSERT INTO kb_articles (category_id, title, body, tags, hidden) VALUES ($1,$2,$3,$4,$5) RETURNING `+kbCols,
			a.CategoryID, a.Title, a.Body, a.Tags, a.Hidden)
	}
	return one[KBArticle](ctx, q, `UPDATE kb_articles SET category_id=$2, title=$3, body=$4, tags=$5, hidden=$6, updated_at=now()
		WHERE id=$1 RETURNING `+kbCols, a.ID, a.CategoryID, a.Title, a.Body, a.Tags, a.Hidden)
}

// DeleteKBArticle removes an article.
func DeleteKBArticle(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM kb_articles WHERE id=$1`, id)
}

// ListNetworkIssues returns issues; unresolved only unless all_.
func ListNetworkIssues(ctx context.Context, q db.Q, all_ bool) ([]NetworkIssue, error) {
	return all[NetworkIssue](ctx, q, `SELECT * FROM network_issues WHERE $1 OR status <> 'resolved' ORDER BY starts_at DESC LIMIT 200`, all_)
}

// GetNetworkIssue loads an issue.
func GetNetworkIssue(ctx context.Context, q db.Q, id int64) (NetworkIssue, error) {
	return one[NetworkIssue](ctx, q, `SELECT * FROM network_issues WHERE id=$1`, id)
}

// SaveNetworkIssue inserts or updates an issue.
func SaveNetworkIssue(ctx context.Context, q db.Q, n NetworkIssue) (NetworkIssue, error) {
	if n.ID == 0 {
		return one[NetworkIssue](ctx, q, `INSERT INTO network_issues (title, body, kind, server_id, priority, status, starts_at, ends_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, n.Title, n.Body, n.Kind, n.ServerID, n.Priority, n.Status, n.StartsAt, n.EndsAt)
	}
	return one[NetworkIssue](ctx, q, `UPDATE network_issues SET title=$2, body=$3, kind=$4, server_id=$5, priority=$6, status=$7,
		starts_at=$8, ends_at=$9 WHERE id=$1 RETURNING *`, n.ID, n.Title, n.Body, n.Kind, n.ServerID, n.Priority, n.Status, n.StartsAt, n.EndsAt)
}

// DeleteNetworkIssue removes an issue.
func DeleteNetworkIssue(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM network_issues WHERE id=$1`, id)
}
