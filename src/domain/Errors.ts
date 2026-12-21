/**
 * What an operation answers when it is not carried out. None of it is a mistake of wsctl's, which would be reported.
 */
import { ErrorReporter, Schema } from "effect";

/**
 * Rules the database enforces, named as the constraints and triggers that do.
 * Nothing checks them in advance: the database has the last word.
 */
export const StoredRule = Schema.Literals([
  "logins_pkey",
  "customers_email_taken",
  "customers_credit_covers",
  "customers_currency_final",
  "customer_groups_name_taken",
  "contacts_email_taken",
  "admins_email_taken",
  "admins_full_access",
  "roles_name_taken",
  "currencies_pkey",
  "currencies_one_default",
  "currencies_default_stays",
  "currencies_decimals_final",
  "product_groups_slug_taken",
  "products_slug_taken",
  "products_in_stock",
  "options_quantities",
  "option_value_not_offered",
  "promotions_code_taken",
  "promotions_dates",
  "tax_rules_area_needs_country",
  "tax_rules_region_taken",
  "servers_username",
  "tlds_pkey",
  "categories_tree",
  "departments_email_taken",
  "ticket_statuses_meaning",
  "ticket_statuses_name",
  "mail_accounts_read_once",
  "mail_filters_taken",
  "mail_templates_name_taken",
  "domains_name_taken",
  "cancel_requests_one_open",
  "affiliates_one_per_customer",
  "invoice_items_credited",
  "invoice_items_funds",
  "corrections_number_taken",
  "invoices_final",
  "invoices_number_taken",
  "invoices_total",
  "invoices_transition",
  "transactions_refund_limit",
  "transactions_reference_taken",
  "project_statuses_name",
  "project_statuses_meaning",
  "time_entries_order",
  "time_entries_one_running",
  "time_entries_billed",
  "in_use",
]);

/** Rules the program enforces. */
export const ProgramRule = Schema.Literals([
  "account_closed",
  "account_in_use",
  "action_in_progress",
  "addon_not_offered",
  "affiliates_disabled",
  "amount_exceeds_balance",
  "amount_exceeds_credit",
  "amount_not_positive",
  "attachment_refused",
  "attachments_too_many",
  "documents_too_many",
  "text_places_wrong",
  "auth_code_required",
  "books_not_set_up",
  "books_rate_without_account",
  "cancellation_not_offered",
  "correction_exceeds_invoice",
  "credentials_wrong",
  "credit_above_maximum",
  "credit_below_minimum",
  "credit_needs_order",
  "currency_not_offered",
  "currency_without_rate",
  "cycle_not_offered",
  "datev_not_set_up",
  "datev_span_in_two_years",
  "department_closed",
  "domain_extra_missing",
  "domain_extra_not_offered",
  "domain_not_available",
  "domain_not_in_state",
  "domain_not_offered",
  "domain_misfit",
  "domain_ascii_only",
  "domain_language",
  "premium_yearly",
  "domain_not_renewable",
  "domain_required",
  "download_empty",
  "draft_keeps_no_line",
  "due_day_out_of_reach",
  "due_too_early",
  "email_not_verified",
  "gateway_disabled",
  "invoice_covers_time",
  "invoice_not_draft",
  "invoice_not_final",
  "invoice_not_unpaid",
  "invoice_on_hold",
  "invoice_renewal_exists",
  "invoice_sells_credit",
  "joint_payments_disabled",
  "link_expired",
  "module_refused",
  "module_settings_incomplete",
  "module_unavailable",
  "module_unreachable",
  "nothing_to_invoice",
  "number_given",
  "only_staff",
  "option_quantity_out_of_range",
  "order_not_pending",
  "password_wrong",
  "payment_by_processor",
  "payment_currency_wrong",
  "payment_declined",
  "payment_in_future",
  "payment_under_way",
  "payout_below_minimum",
  "payout_exceeds_commission",
  "permission_not_yours",
  "price_changed",
  "project_customer_linked",
  "project_other_customer",
  "project_without_tasks",
  "project_without_customer",
  "projects_disabled",
  "product_not_available",
  "promotion_not_valid",
  "quote_accepted",
  "quote_expired",
  "quote_not_open",
  "quote_not_sent",
  "quote_without_account",
  "reference_missing",
  "registrant_required",
  "picture_too_large",
  "picture_unreadable",
  "picture_unsafe",
  "registration_closed",
  "service_not_active",
  "service_not_in_state",
  "server_full",
  "template_unreadable",
  "template_variable_unknown",
  "ticket_changed",
  "ticket_without_message",
  "ticket_closed_by_staff",
  "template_list_alone",
  "time_in_future",
  "time_running",
  "termination_before_suspension",
  "too_many_attempts",
  "totp_already_on",
  "totp_required",
  "totp_wrong",
  "upgrade_changes_nothing",
  "upgrade_not_offered",
  "upgrade_paid_ahead",
  "work_of_others",
]);

export const Rule = Schema.Literals([...StoredRule.literals, ...ProgramRule.literals]);
export type Rule = typeof Rule.Type;

/** The operation breaks a rule; nothing was changed. */
export class Refused extends Schema.TaggedError<Refused, { readonly brand: unique symbol }>()(
  "Refused",
  {
    rule: Rule,
    /** What an outside system said, if it was the one that refused, or the name that is wrong. */
    detail: Schema.optionalKey(Schema.String),
    /** The path to the part of what was sent that it is about, such as `products.1`, if there are several. */
    part: Schema.optionalKey(Schema.String),
  },
  { httpApiStatus: 409 },
) {
  override readonly [ErrorReporter.ignore] = true;
}

/** What was asked for does not exist or belongs to someone else. Nobody can tell the two apart. */
export class NotFound extends Schema.TaggedError<NotFound, { readonly brand: unique symbol }>()(
  "NotFound",
  {},
  { httpApiStatus: 404 },
) {
  override readonly [ErrorReporter.ignore] = true;
}

/** Nobody is signed in, or not any more. */
export class Unauthorized extends Schema.TaggedError<Unauthorized, { readonly brand: unique symbol }>()(
  "Unauthorized",
  {},
  { httpApiStatus: 401 },
) {
  override readonly [ErrorReporter.ignore] = true;
}

/** Whoever is signed in may not do this. */
export class Forbidden extends Schema.TaggedError<Forbidden, { readonly brand: unique symbol }>()(
  "Forbidden",
  {},
  { httpApiStatus: 403 },
) {
  override readonly [ErrorReporter.ignore] = true;
}
