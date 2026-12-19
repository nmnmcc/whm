package store

import (
	"context"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
)

// CreateAffiliate enrols a client.
func CreateAffiliate(ctx context.Context, q db.Q, a Affiliate) (Affiliate, error) {
	return one[Affiliate](ctx, q, `INSERT INTO affiliates (client_id, code, commission_kind, commission, recurring)
		VALUES ($1,$2,$3,$4,$5) RETURNING *`, a.ClientID, a.Code, a.CommissionKind, a.Commission, a.Recurring)
}

// UpdateAffiliate writes commission settings.
func UpdateAffiliate(ctx context.Context, q db.Q, a Affiliate) error {
	return exec(ctx, q, `UPDATE affiliates SET commission_kind=$2, commission=$3, recurring=$4 WHERE id=$1`,
		a.ID, a.CommissionKind, a.Commission, a.Recurring)
}

// GetAffiliate loads an affiliate.
func GetAffiliate(ctx context.Context, q db.Q, id int64) (Affiliate, error) {
	return one[Affiliate](ctx, q, `SELECT * FROM affiliates WHERE id=$1`, id)
}

// GetAffiliateByClient loads a client's affiliate account.
func GetAffiliateByClient(ctx context.Context, q db.Q, clientID int64) (Affiliate, error) {
	return one[Affiliate](ctx, q, `SELECT * FROM affiliates WHERE client_id=$1`, clientID)
}

// GetAffiliateByCode loads an affiliate by referral code.
func GetAffiliateByCode(ctx context.Context, q db.Q, code string) (Affiliate, error) {
	return one[Affiliate](ctx, q, `SELECT * FROM affiliates WHERE code=$1`, code)
}

// CountAffiliateVisit increments the visitor counter.
func CountAffiliateVisit(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `UPDATE affiliates SET visitors=visitors+1 WHERE id=$1`, id)
}

// ListAffiliates returns all affiliates.
func ListAffiliates(ctx context.Context, q db.Q) ([]Affiliate, error) {
	return all[Affiliate](ctx, q, `SELECT * FROM affiliates ORDER BY id DESC`)
}

// AddReferral links a service to an affiliate.
func AddReferral(ctx context.Context, q db.Q, affiliateID, serviceID int64) error {
	_, err := q.Exec(ctx, `INSERT INTO affiliate_referrals (affiliate_id, service_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, affiliateID, serviceID)
	return err
}

// Referral is the affiliate link of a service.
type Referral struct {
	ID          int64
	AffiliateID int64
	ServiceID   int64
	PaidBefore  bool // a commission was already earned on this referral
}

// ReferralForService returns a service's referral, if any.
func ReferralForService(ctx context.Context, q db.Q, serviceID int64) (Referral, error) {
	return one[Referral](ctx, q, `SELECT r.id, r.affiliate_id, r.service_id,
		EXISTS (SELECT 1 FROM affiliate_commissions c WHERE c.referral_id=r.id) AS paid_before
		FROM affiliate_referrals r WHERE r.service_id=$1`, serviceID)
}

// AddCommission records a maturing commission (idempotent per referral and
// invoice) and adds it to the pending balance.
func AddCommission(ctx context.Context, q db.Q, affiliateID, referralID, invoiceID int64, amount money.Amount, matures date.Date) error {
	tag, err := q.Exec(ctx, `INSERT INTO affiliate_commissions (affiliate_id, referral_id, invoice_id, amount, matures_on)
		VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, affiliateID, referralID, invoiceID, amount, matures)
	if err != nil || tag.RowsAffected() == 0 {
		return err
	}
	return exec(ctx, q, `UPDATE affiliates SET pending=pending+$2 WHERE id=$1`, affiliateID, amount)
}

// MatureCommissions moves matured commissions from pending to balance.
func MatureCommissions(ctx context.Context, q db.Q, today date.Date) error {
	_, err := q.Exec(ctx, `WITH m AS (
			UPDATE affiliate_commissions SET cleared=true WHERE NOT cleared AND matures_on <= $1 RETURNING affiliate_id, amount)
		UPDATE affiliates a SET pending = a.pending - s.total, balance = a.balance + s.total
		FROM (SELECT affiliate_id, sum(amount) AS total FROM m GROUP BY affiliate_id) s WHERE a.id = s.affiliate_id`, today)
	return err
}

// Payout moves amount from an affiliate's balance to withdrawn.
func Payout(ctx context.Context, q db.Q, affiliateID int64, amount money.Amount, method string) error {
	if err := exec(ctx, q, `UPDATE affiliates SET balance=balance-$2, withdrawn=withdrawn+$2 WHERE id=$1 AND balance >= $2`,
		affiliateID, amount); err != nil {
		return err
	}
	_, err := q.Exec(ctx, `INSERT INTO affiliate_payouts (affiliate_id, amount, method) VALUES ($1,$2,$3)`, affiliateID, amount, method)
	return err
}

// AffiliateReferralRow is a referral with service details.
type AffiliateReferralRow struct {
	ID          int64     `json:"id"`
	ServiceID   int64     `json:"service_id"`
	ProductName string    `json:"product_name"`
	Status      string    `json:"status"`
	CreatedAt   date.Date `json:"created_at"`
}

// AffiliateReferrals lists an affiliate's referrals.
func AffiliateReferrals(ctx context.Context, q db.Q, affiliateID int64) ([]AffiliateReferralRow, error) {
	return all[AffiliateReferralRow](ctx, q, `SELECT r.id, r.service_id, p.name AS product_name, s.status, r.created_at::date AS created_at
		FROM affiliate_referrals r JOIN services s ON s.id=r.service_id JOIN products p ON p.id=s.product_id
		WHERE r.affiliate_id=$1 ORDER BY r.id DESC`, affiliateID)
}
