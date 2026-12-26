/**
 * What an operation answers when it is not carried out. None of it is a mistake of wsctl's, which would be reported.
 */
import { Effect, ErrorReporter, Schema } from "effect";

import { Puzzle } from "./Captcha.ts";

/**
 * Rules the database enforces, named as the constraints and triggers that do.
 * Nothing checks them in advance: the database has the last word.
 */
export const StoredRule = Schema.Literals([
  "users_email_taken",
  "customers_credit_covers",
  "customers_currency_final",
  "customer_groups_name_taken",
  "contacts_email_taken",
  "contacts_user_once",
  "passkeys_credential_taken",
  "admins_email_taken",
  "admins_full_access",
  "roles_name_taken",
  "stores_name_taken",
  "currencies_pkey",
  "currencies_one_default",
  "currencies_default_stays",
  "currencies_decimals_final",
  "product_groups_slug_taken",
  "products_feature",
  "fields_key_taken",
  "fields_origin",
  "fields_on_invoice",
  "products_slug_taken",
  "products_in_stock",
  "product_upgrades_panel",
  "options_quantities",
  "option_value_not_offered",
  "order_labels_name_taken",
  "order_not_withdrawn",
  "promotions_code_taken",
  "promotions_dates",
  "tax_rules_area_needs_country",
  "tax_rules_region_taken",
  "tlds_pkey",
  "categories_tree",
  "departments_email_taken",
  "services_address_taken",
  "services_depth",
  "services_account_taken",
  "services_panel",
  "blocks_domain_taken",
  "blocks_network_taken",
  "trusted_networks_network_taken",
  "ticket_statuses_meaning",
  "ticket_statuses_name",
  "mail_accounts_read_once",
  "mail_filters_taken",
  "mail_templates_name_taken",
  "domains_name_taken",
  "hooks_name_taken",
  "todos_one_open",
  "cancel_requests_one_open",
  "affiliates_one_per_customer",
  "affiliates_code_taken",
  "invoice_items_credited",
  "invoice_items_funds",
  "corrections_number_taken",
  "invoices_final",
  "invoices_number_taken",
  "invoices_total",
  "invoices_transition",
  "transactions_refund_limit",
  "transactions_reference_taken",
  "record_needed",
  "project_statuses_name",
  "project_statuses_meaning",
  "time_entries_one_running",
  "time_entries_billed",
  "projects_billed",
  "projects_due",
  "identity_providers_slug_taken",
  "identities_taken",
  "identities_one_each",
  "in_use",
  "invoices_stay",
  "accounts_currency_differs",
]);

/** Rules the program enforces. */
export const ProgramRule = Schema.Literals([
  "account_closed",
  "account_in_use",
  "account_open",
  "closing_too_early",
  "erasing_too_early",
  "name_differs",
  "action_not_offered",
  "account_has_credit",
  "account_has_payouts",
  "account_disputed",
  "accounts_grown_together",
  "accounts_same",
  "action_in_progress",
  "address_area_unknown",
  "address_unknown",
  "address_unproven",
  "addon_not_offered",
  "affiliate_is_customer",
  "affiliate_unknown",
  "affiliates_disabled",
  "amount_exceeds_balance",
  "amount_exceeds_credit",
  "amount_not_positive",
  "article_original",
  "attachment_refused",
  "attachments_too_many",
  "backup_key_missing",
  "bank_entry_settled",
  "documents_too_many",
  "watched_too_many",
  "backup_gives_way",
  "servers_username",
  "text_places_wrong",
  "auth_code_required",
  "block_own_address",
  "books_month_running",
  "books_not_set_up",
  "books_nothing_open",
  "books_rate_without_account",
  "campaign_not_in_state",
  "cancellation_not_offered",
  "certificate_checked",
  "code_wrong",
  "contact_not_member",
  "payer_without_address",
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
  "domain_key_unseen",
  "domain_signed",
  "domain_of_website",
  "domain_not_offered",
  "domain_misfit",
  "domain_ascii_only",
  "domain_language",
  "premium_yearly",
  "domain_not_renewable",
  "domain_required",
  "download_empty",
  "file_missing",
  "signature_not_wanted",
  "mail_not_repeatable",
  "draft_keeps_no_line",
  "billable_recurs",
  "due_day_out_of_reach",
  "handover_day_out_of_reach",
  "day_not_ahead",
  "due_too_early",
  "end_decided",
  "end_too_early",
  "resumption_too_early",
  "email_not_verified",
  "gateway_disabled",
  "gateway_currency",
  "gateway_currencies",
  "hook_not_encrypted",
  "handover_addon",
  "handover_one_user",
  "handover_other_currency",
  "handover_to_owner",
  "first_invoice_unpaid",
  "invitation_not_open",
  "invoice_covers_time",
  "invoice_not_draft",
  "invoice_not_final",
  "invoice_not_unpaid",
  "invoice_unknown",
  "dispute_not_answerable",
  "currency_not_published",
  "tax_rate_not_published",
  "invoice_on_hold",
  "invoice_renewal_exists",
  "invoice_sells_credit",
  "joint_payments_disabled",
  "link_expired",
  "entry_links_off",
  "elsewhere_failed",
  "captcha_incomplete",
  "change_billed",
  "application_unknown",
  "phone_pin_off",
  "phone_pin_wrong",
  "module_refused",
  "module_settings_incomplete",
  "module_unavailable",
  "module_unreachable",
  "news_subject_out",
  "nothing_to_invoice",
  "number_given",
  "numbers_alike",
  "only_staff",
  "option_quantity_out_of_range",
  "order_brings_nothing_back",
  "order_is_pending",
  "order_label_unfit",
  "order_not_pending",
  "order_not_cancellable",
  "order_not_refunded",
  "passkey_alone",
  "passkey_missing",
  "passkey_refused",
  "password_leaked",
  "password_short",
  "password_used",
  "password_wrong",
  "pay_method_removal_closed",
  "way_not_offered",
  "payment_by_processor",
  "payment_handed_over",
  "payment_currency_wrong",
  "payment_declined",
  "payment_in_future",
  "payment_refunded",
  "payment_without_reference",
  "payment_under_way",
  "transfer_not_awaited",
  "charge_not_movable",
  "objections_off",
  "invoice_objected",
  "iban_wrong",
  "payment_unknown",
  "commission_worthless",
  "payout_below_minimum",
  "payout_exceeds_commission",
  "payout_to_bank_disabled",
  "payout_without_account",
  "payout_not_waiting",
  "transfers_not_sepa",
  "note_not_yours",
  "permission_not_yours",
  "copies_not_yours",
  "copies_beyond_website",
  "permission_beyond_website",
  "limits_not_yours",
  "rights_of_oneself",
  "website_unknown",
  "plugin_refused",
  "price_change_begun",
  "price_change_empty",
  "price_change_outdated",
  "price_notice_short",
  "price_changed",
  "price_not_held",
  "password_not_held",
  "project_customer_linked",
  "project_other_customer",
  "project_without_tasks",
  "task_unseen",
  "task_waiting",
  "task_answered",
  "project_without_customer",
  "project_not_hourly",
  "costs_of_billing",
  "project_without_price",
  "fee_closed",
  "end_before_begin",
  "agreed_limit",
  "in_progress",
  "ticket_without_customer",
  "projects_disabled",
  "product_not_available",
  "promotion_not_valid",
  "promotion_not_begun",
  "promotion_over",
  "promotion_once",
  "promotion_new_customers",
  "promotion_present_customers",
  "promotion_other_customers",
  "promotion_other_domains",
  "promotion_other_cycle",
  "promotion_other_products",
  "renewal_not_offered",
  "quantity_not_offered",
  "quote_accepted",
  "quote_asked",
  "quote_changed",
  "quote_expired",
  "quote_not_open",
  "quote_not_sent",
  "quote_of_change",
  "quote_of_order",
  "quote_open",
  "quote_outdated",
  "quote_without_account",
  "reference_missing",
  "registrant_required",
  "email_domain_refused",
  "profile_incomplete",
  "profile_locked",
  "picture_too_large",
  "picture_unreadable",
  "picture_unsafe",
  "picture_used",
  "registration_closed",
  "registration_with_order",
  "reset_closed",
  "second_step_demanded",
  "second_step_missing",
  "second_step_first",
  "recovery_codes_expired",
  "last_way_in",
  "service_not_active",
  "service_not_in_state",
  "server_full",
  "network_blocked",
  "sign_in_elsewhere",
  "sign_in_expired",
  "not_let_in",
  "staff_networks_without_own",
  "shares_exceed_money",
  "statement_currency_unknown",
  "statement_unreadable",
  "template_unreadable",
  "template_variable_unknown",
  "field_answer",
  "field_kind_kept",
  "field_pattern_unreadable",
  "field_unknown",
  "field_not_settable",
  "field_setting_department",
  "field_setting_kept",
  "placeholder_unknown",
  "ticket_changed",
  "answer_sent",
  "view_for_others",
  "not_for_assignee",
  "ticket_without_message",
  "ticket_closed_by_staff",
  "template_list_alone",
  "template_list_in_list",
  "mail_for_one_person",
  "mail_without_reader",
  "mail_incomplete",
  "time_free",
  "time_in_future",
  "time_running",
  "termination_before_suspension",
  "exemption_unexplained",
  "totp_wrong",
  "upgrade_changes_nothing",
  "einvoice_buyer_address",
  "einvoice_buyer_peppol",
  "einvoice_buyer_reference",
  "einvoice_currency",
  "einvoice_no_access_point",
  "einvoice_payment",
  "einvoice_second_tax",
  "einvoice_seller_address",
  "einvoice_seller_contact",
  "einvoice_seller_identity",
  "einvoice_seller_peppol",
  "einvoice_seller_tax_id",
  "einvoice_tax_mismatch",
  "einvoice_untaxed_category",
  "einvoice_untaxed_mixed",
  "einvoice_undelivered",
  "upgrade_not_offered",
  "upgrade_paid_ahead",
  "usage_price_missing",
  "work_not_fitting",
  "work_of_others",
  "zone_changed",
  "too_many_asked",
  "asked_lately",
  "zone_hindered",
  "task_not_skippable",
  "task_without_rule",
]);

export const Rule = Schema.Literals([...StoredRule.literals, ...ProgramRule.literals]);
export type Rule = typeof Rule.Type;

/** What everyone is told who asked for something that was not done. */
const spoken = {
  /** What happened, in the language of whoever reads the answer. It is there for people, and programs go by the other fields. */
  message: Schema.String.pipe(Schema.withConstructorDefault(Effect.succeed(""))),
};

/** Why something is not possible. */
export const Reason = Schema.Struct({
  rule: Rule,
  /** What an outside system said, if it was the one that refused, or the name that is wrong. */
  detail: Schema.optionalKey(Schema.String),
});
export type Reason = typeof Reason.Type;

/** The operation breaks a rule; nothing was changed. */
export class Refused extends Schema.TaggedError<Refused, { readonly brand: unique symbol }>()(
  "Refused",
  {
    ...Reason.fields,
    /** The path to the part of what was sent that it is about, such as `products.1`, if there are several. */
    part: Schema.optionalKey(Schema.String),
    /** How often it can be tried again, if that is counted. */
    triesLeft: Schema.optionalKey(Schema.Int),
    ...spoken,
  },
  { httpApiStatus: 409 },
) {
  override readonly [ErrorReporter.ignore] = true;
}

/** The key of a call came with another one before. */
export class Reused extends Schema.TaggedError<Reused, { readonly brand: unique symbol }>()("Reused", spoken, {
  httpApiStatus: 422,
}) {
  override readonly [ErrorReporter.ignore] = true;
}

/** What was asked for does not exist or belongs to someone else. Nobody can tell the two apart. */
export class NotFound extends Schema.TaggedError<NotFound, { readonly brand: unique symbol }>()("NotFound", spoken, {
  httpApiStatus: 404,
}) {
  override readonly [ErrorReporter.ignore] = true;
}

/** Why wsctl does not know who calls. */
export const Stranger = Schema.Literals([
  /** There is neither a session nor a key, or none that wsctl knows any more. */
  "unknown",
  /** What was sent as a key is none of wsctl, or was not copied as a whole. */
  "malformed",
  /** The key was made for a time that is over. */
  "expired",
]);
export type Stranger = typeof Stranger.Type;

/** Nobody is signed in, or not any more. */
export class Unauthorized extends Schema.TaggedError<Unauthorized, { readonly brand: unique symbol }>()(
  "Unauthorized",
  { why: Stranger.pipe(Schema.withConstructorDefault(Effect.succeed("unknown" as const))), ...spoken },
  { httpApiStatus: 401 },
) {
  override readonly [ErrorReporter.ignore] = true;
}

/** A person has to show that they are one first, with the puzzle that comes along. */
export class Unproven extends Schema.TaggedError<Unproven, { readonly brand: unique symbol }>()(
  "Unproven",
  { puzzle: Puzzle, ...spoken },
  { httpApiStatus: 428 },
) {
  override readonly [ErrorReporter.ignore] = true;
}

/** Whoever is signed in has to show again that it is them before they do this. Then the same call goes through. */
export class Unconfirmed extends Schema.TaggedError<Unconfirmed, { readonly brand: unique symbol }>()(
  "Unconfirmed",
  spoken,
  { httpApiStatus: 403 },
) {
  override readonly [ErrorReporter.ignore] = true;
}

/** What keeps someone from doing something. */
export const Obstacle = Schema.Literals([
  /** Their role, or what they were given in the account, does not include it. */
  "permission",
  /** It is for the owner of the account. */
  "owner",
  /** It is for a person: neither for a program, nor for staff in the place of a customer. */
  "in_person",
  /** They have to set up a second step before anything else. */
  "second_step",
  /** The key does not work in the network that the call comes from. */
  "network",
  /** The key may only look, and this changes something. */
  "read_only",
  /** Staff are in the account of a customer only to look, and this changes something. */
  "looks_only",
  /** They look at everything as another role would, and this changes something. */
  "looks_as_role",
  /** Nobody in the network that the call comes from gets an answer. */
  "blocked",
  /** The page of another site had the browser send it. */
  "other_site",
]);
export type Obstacle = typeof Obstacle.Type;

/** Whoever is signed in may not do this. */
export class Forbidden extends Schema.TaggedError<Forbidden, { readonly brand: unique symbol }>()(
  "Forbidden",
  {
    why: Obstacle,
    /** The permissions of which one is enough. There are none if none would help. */
    needs: Schema.Array(Schema.String).pipe(Schema.withConstructorDefault(Effect.succeed([]))),
    ...spoken,
  },
  { httpApiStatus: 403 },
) {
  override readonly [ErrorReporter.ignore] = true;
}

/** The name of the limit for wrong passwords. The other ways to sign in stay open when it is reached. */
export const passwordPolicy = "password";

/** It was tried too often. Nothing was done, and the same call goes through later. */
export class TooMany extends Schema.TaggedError<TooMany, { readonly brand: unique symbol }>()(
  "TooMany",
  {
    /** The name of the limit. */
    policy: Schema.String,
    /** How many tries there are in how many seconds. */
    limit: Schema.Int,
    seconds: Schema.Int,
    /** When there is another one. */
    until: Schema.DateTimeUtc,
    ...spoken,
  },
  { httpApiStatus: 429 },
) {
  override readonly [ErrorReporter.ignore] = true;
}

/** Everything that wsctl answers instead of doing what was asked. */
export const Denial = Schema.Union([
  Refused,
  Reused,
  NotFound,
  Unauthorized,
  Unproven,
  Unconfirmed,
  Forbidden,
  TooMany,
]);
export type Denial = typeof Denial.Type;
