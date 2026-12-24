/** The words of what all pages have in common. The other languages have the same ones. */
import type { PartName } from "#domain/Places";
import type { Problem, Shape } from "#domain/Problem";
import type { Mode } from "#domain/Site";
import type { SpanName } from "#domain/Spans";

import type { Format } from "../../Format.ts";
import type { Cases } from "../../Messages.ts";
import { type Count, pluralOf } from "../../Plural.ts";

const plural = pluralOf("en");

const shape: Readonly<Record<Shape, string>> = {
  account_number: "4 to 8 digits",
  affiliate_code: "3 to 20 characters: a to z, 0 to 9",
  iban: "Check digits of the IBAN do not match",
  area_with_country: "State or province without its country",
  whole_member_state: "Rates published only for whole member states of the European Union",
  cart_filled: "Nothing to order",
  cart_small: "More than one order can hold",
  clock_time: "Format: 14:30",
  confirmed: "Confirmation required",
  color: "Format: #0a6549",
  document_name: "{{number}} required; besides it only {{title}}, {{date}} and {{company}}",
  country: "No country or region chosen",
  currency: "Three letters: EUR, JPY",
  data_parts: "Not among the parts offered",
  date: "Date required",
  email: "Not an e-mail address",
  end_after_start: "End before the beginning",
  one_day: "One day at most",
  extension: "Format: .com, .jp",
  choice: "Not among the choices",
  field_key: "Small letters, digits and underscores, beginning with a letter: tax_office",
  field_pattern: "Not in the form that the field asks for",
  pattern: "Regular expression in the syntax of RE2, without back-references and look-around",
  seen_by_customers: "Only fields that customers see can be required",
  shown_not_secret: "Passwords are neither printed on invoices nor counted in reports",
  bucket: "Letters, digits, dots, hyphens and underscores",
  host_key: "Format: SHA256:…, as ssh-keygen -l shows it",
  certificate_fingerprint: "SHA-256: 32 pairs of 0–9 and A–F, with colons between them",
  file_extension: "Format: .pdf",
  file_size: "File too large",
  file_type: "File type not accepted",
  idn_language: "Language only for new names in letters other than a to z",
  host: "Format: example.com",
  ip_address: "Format: 203.0.113.10",
  alias_alone: "No other record beside a CNAME record of the same name",
  ipv4_address: "Format: 203.0.113.10",
  ipv6_address: "Format: 2001:db8::10",
  mailbox: "Part before the @, or * for all addresses",
  mailbox_name: "Part before the @: info",
  registry_tag: "Letters, digits and hyphens: EXAMPLE-TAG",
  mail_read: "No server for reading",
  mail_sent: "No server for sending",
  maximum_after_minimum: "Maximum less than the minimum",
  network: "Format: 203.0.113.10 or 203.0.113.0/24",
  not_zero: "Amount other than zero required",
  number_format: "{NUMBER} exactly once; besides it only {YEAR}, {MONTH} and {DAY}",
  number_formats: "Same format as another kind of document",
  number_period: "{YEAR} required for numbers that begin anew each year, and {MONTH} too for each month",
  phone: "Number in the country of the address, or with country calling code: +81 3 1234 5678",
  promotion_code: "Letters, digits, hyphens and underscores only",
  readable: "Unreadable characters",
  return_address: "https://… or http://localhost…, without #",
  second_code: "Six digits, or a recovery code of 16 characters",
  same_length: "Not the same number of digits as the other accounts",
  share: "0 to 100 percent",
  single_line: "One line only",
  six_weeks: "Six weeks at most",
  rising_steps: "First step from 0, each further one above the one before",
  slug: "Letters and digits, with hyphens between them",
  some_action: "No action chosen",
  some_language: "Text required in at least one language",
  some_product: "No product or add-on chosen",
  some_text: "Text required",
  termination_after_suspension: "Termination before suspension",
  terms_accepted: "Terms of service not accepted",
  ticket_number: "Ticket number as in the mails about it",
  totp_code: "Six digits",
  totp_secret: "Key expired",
  two_decimals: "Number with two decimals at most",
  unique: "Each only once",
  secure_address: "Format: https://…",
  word: "One word, without spaces and commas",
  leitweg_id: "Leitweg-ID with check digits: 04011000-1234512345-06",
  bic: "8 or 11 letters and digits: BYLADEM1001",
  peppol_id: "Peppol ID of the account missing",
  buyer_reference: "Leitweg-ID or buyer reference required for this format",
  number_pattern: "Capital letters, digits, hyphens, and {{number}} or {{code}}; 20 characters at most",
  web_address: "Format: https://example.com",
  one_file: "Exactly one file",
  measurement_id: "Format: G-ABC123DEF4",
  month: "Format: 2027-04",
  script: "Code only, without <script> and </script>",
  zone: "No time zone chosen",
};

export const common = {
  details: "Details",
  all: "All",
  new: "New",
  skip: "Skip to the content",
  menu: "Menu",
  path: "Path",
  language: "Language",
  account: "Account",
  /** The menu of whoever is signed in. */
  accountOf: (name: string) => `Account: ${name}`,
  /** In place of the name of a customer whose account was erased, and what was bought in it. */
  erased: "Erased",
  more: "More actions",
  /** Whether the pages are light or dark. */
  appearance: "Appearance",
  modes: { system: "As the device", light: "Light", dark: "Dark" } satisfies Readonly<Record<Mode, string>>,
  notifications: "Notifications",
  signIn: "Sign in",
  signOut: "Sign out",
  /** Of wsctl itself. */
  source: "Source code (AGPL)",
  save: "Save",
  saved: "Saved",
  /** Takes back what was just done. */
  undo: "Undo",
  undone: "Undone",
  effects: "Effects",
  moreEffects: (count: string) => `${count} more`,
  /** What is done, or what something is, before the name of what it is about. It is heard where the name is not seen beside it. */
  about: (what: string, name: string) => `${what}: ${name}`,
  /** The places of things in an order that people make. */
  places: {
    name: "Order",
    up: (name: string) => `Move ${name} up`,
    down: (name: string) => `Move ${name} down`,
    place: (name: string, place: Count, all: Count) => `${name}: place ${place.text} of ${all.text}`,
  },
  /** Work on several things at once. */
  several: {
    all: "Select all",
    none: "Select none",
    choose: (name: string) => `Select ${name}`,
    /** In the bar that has what can be done with them. */
    count: (number: string) => `${number} selected`,
    deed: "Selection",
    done: "Done",
    refused: "Not changed",
  },
  /** How much of a form is not saved yet. */
  unsaved: (changes: Count): string =>
    plural(changes, { one: `${changes.text} change`, other: `${changes.text} changes` }),
  /** Before a page or a form is left that holds something that was entered and not sent. */
  discarding: {
    question: "Discard changes",
    label: "Discard",
  },
  cancel: "Cancel",
  close: "Close",
  /** Above the puzzle of a service that is not sure that a person sends a form. */
  confirmPerson: "Confirm that a person is here",
  add: "Add",
  edit: "Edit",
  remove: "Delete",
  /** Takes something out of a list, where it lives on or never was more than an entry. */
  takeOut: "Remove",
  moveUp: "Move up",
  moveDown: "Move down",
  copy: "Copy",
  copied: "Copied",
  notCopied: "Copying failed",
  back: "Back",
  search: "Search",
  any: "All",
  clear: "Clear",
  clearAll: "Clear filters",
  filter: "Filters",
  /** By what a list is in order, where its columns have no heads to press. */
  order: {
    label: "Sort by",
    ascending: (name: string) => `${name}, ascending`,
    descending: (name: string) => `${name}, descending`,
  },
  otherLanguages: "Other languages",
  pages: "Pages of this list",
  newest: "Newest",
  older: "Older",
  payMethods: {
    method: "Payment method",
    added: "Added",
    state: "Status",
    valid: "Valid",
    expired: "Expired",
    unusable: "Not in use",
    name: "Name",
    way: "Payment provider",
    anyWay: "Any",
    chooseWay: "Choose the payment provider",
    month: "Month",
    year: "Year",
    address: "Own billing address",
    keep: "Save",
    add: "New payment method",
    addWith: (provider: string) => `Add with ${provider}`,
    edit: "Edit payment method",
    question: (method: string) => `Delete ${method}`,
    consequence: "No more charges to it",
    pending: "Waiting for the bank",
    failed: "Payment method not saved",
  },
  /** What something costs from a day on. */
  priceFrom: (price: string, day: string) => `${price} from ${day}`,
  /** Which days something is about. */
  spans: {
    label: "Period",
    names: {
      this_month: "This month",
      last_month: "Last month",
      this_quarter: "This quarter",
      this_year: "This year",
      twelve_months: "Last 12 months",
    } satisfies Readonly<Record<SpanName, string>>,
    byDays: "Choose days",
    from: "From",
    until: "Until",
  },
  retry: "Try again",
  providerUnavailable: "Payment provider does not answer",
  loading: "Loading…",
  /** What a page tells before its scripts have started: that a press is kept, or that they never will. */
  early: {
    held: "Page loading, action noted",
    stuck: "JavaScript missing or turned off: buttons and forms do not work",
  },
  yes: "Yes",
  no: "No",
  none: "None",
  /** Stands where nobody has answered yet, which is no answer. */
  notGiven: "Not given",
  optional: "(optional)",
  /** A choice that has not been made yet. */
  choose: "Choose",
  /** Stands in the empty field for a secret that is stored and never shown. */
  stored: "Stored",
  error: "Error",
  reveal: "Show what is typed",
  nothing: "Nothing",
  notFound: "Nothing found",
  missingPage: "Page not found",
  forbiddenPage: "No access",
  einvoice: {
    title: "E-invoices",
    /** One of them, of one document. */
    file: "E-invoice",
    format: "Invoices arrive as",
    /** What an account receives that has not chosen, by the name of what the operator sends. */
    usual: (format: string) => `Standard: ${format}`,
    leitwegId: "Leitweg-ID",
    reference: "Buyer reference",
    peppol: "Receives through Peppol",
    peppolScheme: "Scheme",
    peppolValue: "Peppol ID",
    ubl: "XML (UBL)",
    cii: "XML (CII)",
  },
  country: "Country or region",
  street: "Street address",
  /** Where the city is part of it. */
  address: "Address",
  /** Beside a part of an address that is still empty. Nobody can know that every address has it. */
  usualPart: "Usual in this country",
  phoneHint: "National, or with + and country code",
  /** How a number without a calling code was understood. */
  phoneRead: (number: string) => `Saved as ${number}`,
  /** What people call the parts of an address, which depends on the country. */
  place: {
    area: "Area",
    city: "City or town",
    county: "County",
    department: "Department",
    district: "District",
    do_si: "Province or city (do/si)",
    eircode: "Eircode",
    emirate: "Emirate",
    island: "Island",
    neighborhood: "Neighbourhood",
    oblast: "Region (oblast)",
    parish: "Parish",
    pin: "PIN code",
    post_town: "Post town",
    postal: "Postal code",
    prefecture: "Prefecture",
    province: "Province",
    region: "Region",
    sorting_code: "Sorting code",
    state: "State",
    suburb: "Suburb",
    townland: "Townland",
    village_township: "Village or township",
    zip: "ZIP code",
  } satisfies Readonly<Record<PartName, string>>,
  /** The messages of a ticket, as both sides see them. */
  conversation: {
    label: "Messages",
    earlier: (count: string): string => `Earlier messages (${count})`,
    stale: "No connection, new messages missing",
    edited: "Edited",
    formerNumbers: "Former numbers",
  },
  /** A project, as both sides see it. */
  project: {
    progress: (done: string, tasks: Count): string =>
      plural(tasks, { one: `${done} of ${tasks.text} task done`, other: `${done} of ${tasks.text} tasks done` }),
    noTasks: "No tasks",
    worked: (hours: string, minutes: string): string => `${hours} h ${minutes} min`,
    dueOn: "Due",
    done: "Done",
    task: "Task",
    who: "Who",
    began: "Began",
    duration: "Time",
    altogether: "Altogether",
  },
  /** The field for a text with Markdown. */
  writing: {
    seek: "Search by name",
    marks: "Formatting",
    bold: "Bold",
    italic: "Italic",
    code: "Code",
    link: "Link",
    list: "List",
    quote: "Quote",
    preview: "Preview",
    quoteFrom: "Quote a message",
    /** Below a text that is there again after the page was closed. */
    kept: "Draft kept in this browser",
  },
  /** Another plan, another term or other options for a running service. */
  change: {
    /** What a service becomes with a renewal, if that is planned. */
    coming: (plan: string) => `Changes to ${plan}`,
    cycle: "Billed",
    dueNow: "Due now",
    plan: "Plan",
    after: "Price from then on",
    none: "No other plan or term",
    options: "Options",
    priced: (name: string, price: string) => `${name} (${price})`,
    each: (price: string) => `${price} each`,
  },
  /** Files that come with a message. There can always be several. */
  files: {
    add: "Add files",
    remove: (name: string): string => `Remove ${name}`,
    hint: (most: string, size: string, types: string): string => `Up to ${most} files, ${size} each: ${types}`,
    choose: "Choose a file",
    one: (size: string): string => `At most ${size}`,
  },
  /** Why something could not be shown or done, apart from the rules. */
  failure: {
    title: "Error",
    invalid: "Form incomplete or wrong",
    tooLarge: "Upload too large",
    outdated: "Page older than the last update",
    unreachable: "No connection to the server",
    broken: "Error at the server",
  },
  problem: (format: Format): Cases<Problem> => ({
    Missing: () => "Required",
    TooShort: ({ least }) =>
      plural(format.count(least), {
        one: `At least ${format.number(least)} character`,
        other: `At least ${format.number(least)} characters`,
      }),
    TooLong: ({ most }) =>
      plural(format.count(most), {
        one: `At most ${format.number(most)} character`,
        other: `At most ${format.number(most)} characters`,
      }),
    TooFew: ({ least }) =>
      plural(format.count(least), {
        one: `At least ${format.number(least)} entry`,
        other: `At least ${format.number(least)} entries`,
      }),
    TooMany: ({ most }) =>
      plural(format.count(most), {
        one: `At most ${format.number(most)} entry`,
        other: `At most ${format.number(most)} entries`,
      }),
    TooSmall: ({ least }) => `At least ${format.number(least)}`,
    OutOfRange: ({ least, most }) => `${format.number(least)} to ${format.number(most)}`,
    NotPositive: () => "More than zero",
    NotWhole: () => "Whole number",
    NotNumber: () => `Number such as ${format.number(1234.5)}`,
    Misshapen: ({ shape: expected }) => shape[expected],
    Unknown: () => "Not possible here",
  }),
};
export type Common = typeof common;
