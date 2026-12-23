-- A payment that was taken out of the books can come back into them, such as
-- after a dispute that is won in the end. Then the entry that took it out
-- counts no more: only one that counts is left at any time.
CREATE OR REPLACE FUNCTION post_transaction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    about uuid := coalesce(NEW.refund_of, NEW.strike_of, NEW.restore_of);
    moved transactions;
    taken bigint;
    rest  bigint;
BEGIN
    IF about IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO moved FROM transactions WHERE id = about;
    IF moved.customer_id <> NEW.customer_id OR num_nonnulls(moved.refund_of, moved.strike_of, moved.restore_of) > 0
        OR (NEW.refund_of IS NOT NULL AND moved.amount < 0) THEN
        PERFORM violates('transactions_refund_of', 'what goes back is of a payment of the same customer');
    END IF;
    IF NEW.restore_of IS NOT NULL THEN
        UPDATE transactions SET is_struck = true WHERE strike_of = about AND NOT is_struck RETURNING amount INTO taken;
        IF taken IS NULL OR NEW.amount <> -taken THEN
            PERFORM violates('transactions_restored', 'what comes back into the books was taken out of them');
        END IF;
        UPDATE transactions SET is_struck = false WHERE id = about;
        RETURN NULL;
    END IF;
    SELECT moved.amount + sum(amount) INTO rest FROM transactions WHERE about IN (refund_of, strike_of, restore_of);
    IF rest * sign(moved.amount) < 0 THEN
        PERFORM violates('transactions_refund_limit', 'no more can be refunded than was paid');
    END IF;
    IF NEW.strike_of IS NOT NULL THEN
        IF rest <> 0 THEN
            PERFORM violates('transactions_struck', 'what is taken out of the books is taken out whole');
        END IF;
        UPDATE transactions SET is_struck = true WHERE id = about;
    END IF;
    RETURN NULL;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION check_transaction() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    about  uuid;
    family uuid[];
    whole  bigint;
    least  bigint;
    shared bigint;
    credit bigint;
BEGIN
    SELECT coalesce(refund_of, strike_of, restore_of, id) INTO about FROM transactions
        WHERE id = (CASE TG_TABLE_NAME WHEN 'transactions' THEN to_jsonb(NEW) ->> 'id' ELSE to_jsonb(NEW) ->> 'transaction_id' END)::uuid;
    IF about IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT array_agg(id), sum(amount) INTO family, whole FROM transactions WHERE about IN (id, refund_of, strike_of, restore_of);
    SELECT coalesce(min(amount), 0), coalesce(sum(amount), 0) INTO least, shared
        FROM (SELECT sum(amount) AS amount FROM allocations WHERE transaction_id = ANY (family) GROUP BY invoice_id) AS shares;
    SELECT coalesce(sum(amount), 0) INTO credit FROM credit_entries WHERE transaction_id = ANY (family);
    IF least < 0 OR shared > greatest(whole, 0) OR credit NOT IN (0, whole - shared) THEN
        PERFORM violates('transactions_allocated', format('what became of transaction %s is not what it was', about));
    END IF;
    RETURN NULL;
END $$;
