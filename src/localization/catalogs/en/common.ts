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
  account_number: "Use 4 to 8 digits.",
  area_with_country: "Choose a country for this state or province.",
  whole_member_state: "Only the rates of whole member states of the European Union are published.",
  cart_filled: "There is nothing to order yet.",
  cart_small: "This is more than one order can hold. Please split it.",
  clock_time: "Enter a time such as 14:30.",
  confirmed: "Please confirm this first.",
  color: "Enter a colour such as #0a6549.",
  document_name: "Use {{number}} in the name, and otherwise only {{title}}, {{date}} and {{company}}.",
  country: "Choose a country or region.",
  currency: "Enter the three letters of a currency, such as EUR or JPY.",
  data_parts: "Choose the parts among those offered.",
  date: "Enter a date.",
  email: "This is not an e-mail address.",
  end_after_start: "The end must come after the beginning.",
  one_day: "An entry can be at most a day long.",
  extension: "Enter a domain extension, such as .com or .jp.",
  choice: "Choose one of the choices.",
  field_key: "Use small letters, digits and underscores, beginning with a letter, such as tax_office.",
  field_pattern: "This is not in the form that the description of the field asks for.",
  pattern:
    "Enter a regular expression in the syntax of RE2. Back-references, look-around and hundreds of repetitions are not possible.",
  seen_by_customers: "Only a field that customers see can be required, as only customers are held to it.",
  shown_not_secret: "A password is never shown, so it can be neither printed on invoices nor counted in reports.",
  bucket: "Enter the name of a bucket: letters, digits, dots, hyphens and underscores.",
  host_key: "Enter a fingerprint that begins with SHA256:, as ssh-keygen -l shows it.",
  certificate_fingerprint:
    "Enter a SHA-256 fingerprint: 32 pairs of the digits 0–9 and letters A–F, with colons between them.",
  file_extension: "Enter a file extension, such as .pdf.",
  file_size: "This file is too large.",
  file_type: "This type of file is not accepted.",
  idn_language: "Only a new name in other letters than a to z has a language.",
  host: "Enter a name such as example.com.",
  ip_address: "Enter an IP address, such as 203.0.113.10.",
  alias_alone: "A name with a CNAME record cannot have any other record.",
  ipv4_address: "Enter an IPv4 address, such as 203.0.113.10.",
  ipv6_address: "Enter an IPv6 address, such as 2001:db8::10.",
  mailbox: "Enter what stands before the @ of an address, or * for all addresses.",
  mailbox_name: "Enter what stands before the @ of the address, such as info.",
  registry_tag: "Enter a tag of letters, digits and hyphens, such as EXAMPLE-TAG.",
  mail_read: "Nothing can be read there. Enter a server for reading first.",
  mail_sent: "Nothing can be sent from there. Enter a server for sending first.",
  maximum_after_minimum: "The maximum must not be less than the minimum.",
  network: "Enter an IP address or a network, such as 203.0.113.0/24.",
  not_zero: "Enter an amount other than zero.",
  number_format: "Write {NUMBER} exactly once. Besides it, only {YEAR}, {MONTH} and {DAY} can stand in braces.",
  number_formats: "Two kinds of documents would get the same numbers. Give each its own format.",
  number_period:
    "Numbers that begin at 1 each year need {YEAR}, and those that do so each month also need {MONTH}. Otherwise a number would be given twice.",
  phone:
    "Enter the number as it is dialled in the country of the address, or with + and the country calling code, such as +81 3 1234 5678.",
  promotion_code: "Use only letters, digits, hyphens and underscores.",
  readable: "This contains characters that cannot be read.",
  return_address:
    "Enter an address that begins with https://, or with http://localhost on your own computer, and has no #.",
  second_code: "Enter the six digits of your authenticator, or a recovery code of 16 characters.",
  same_length: "All accounts need the same number of digits.",
  share: "Enter a percentage from 0 to 100.",
  single_line: "This must be a single line.",
  six_weeks: "At most six weeks can be shown at once.",
  rising_steps: "The first step begins at 0, and each other one beyond the one before.",
  slug: "Use only letters and digits, with hyphens between them.",
  some_action: "Please choose something to do.",
  some_language: "Enter this in at least one language.",
  some_product: "Please choose at least one product or add-on.",
  some_text: "Please write something.",
  termination_after_suspension: "Services can only be ended after they were suspended.",
  terms_accepted: "Please accept the terms first.",
  totp_code: "Enter the six digits that your authenticator shows.",
  totp_secret: "This key does not work any more. Please start again.",
  two_decimals: "Enter a number with at most two decimals.",
  unique: "Nothing may appear twice.",
  secure_address: "Enter an address that begins with https://.",
  word: "Use a single word without spaces and commas.",
  leitweg_id: "Enter a Leitweg-ID with its check digits, such as 04011000-1234512345-06.",
  bic: "Enter a BIC of 8 or 11 letters and digits, such as BYLADEM1001.",
  peppol_id: "Peppol needs the Peppol ID of the account, to which documents are sent.",
  buyer_reference: "Enter a Leitweg-ID or a buyer reference, which these e-invoices need.",
  number_pattern:
    "Use capital letters, digits and hyphens, and {{number}} or {{code}}. Numbers can have up to 20 characters.",
  web_address: "Enter a web address, such as https://example.com.",
  one_file: "Choose exactly one file.",
  measurement_id: "Enter a measurement ID, such as G-ABC123DEF4.",
  month: "Enter a month, such as 2027-04.",
  script: "Enter only the code, without <script> and </script>.",
  zone: "Choose a time zone.",
};

export const common = {
  skip: "Skip to the content",
  menu: "Menu",
  language: "Language",
  account: "Account",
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
  saved: "Saved.",
  /** Takes back what was just done. */
  undo: "Undo",
  undone: "Undone.",
  /** How much of a form is not saved yet. */
  unsaved: (changes: Count): string =>
    plural(changes, { one: `${changes.text} change`, other: `${changes.text} changes` }),
  /** Before a page or a form is left that holds something that was entered and not sent. */
  discarding: {
    question: "Discard what you have entered?",
    consequence: "It has been neither saved nor sent yet.",
    label: "Discard",
  },
  cancel: "Cancel",
  close: "Close",
  /** Above the puzzle of a service that is not sure that a person sends a form. */
  confirmPerson: "Confirm that you are a person",
  add: "Add",
  edit: "Edit",
  /** Stands at the end of a line that leads to where it is changed. */
  changeThis: "Change",
  remove: "Remove",
  moveUp: "Move up",
  moveDown: "Move down",
  copy: "Copy",
  copied: "Copied.",
  notCopied: "Please select it and copy it yourself.",
  back: "Back",
  search: "Search",
  any: "All",
  clear: "Clear",
  clearAll: "Clear filters",
  otherLanguages: "Other languages",
  pages: "Pages of this list",
  newest: "Newest",
  older: "Older",
  payMethods: {
    method: "Payment method",
    isDefault: "Charged by default",
    expired: "Expired",
    unusable: "Not in use",
    name: "Name",
    nameHint: "To tell it apart from others, such as “Company card”.",
    expiresHint: "Only when the bank has sent a new card with the same number.",
    way: "Payment provider",
    anyWay: "Any, as the customer likes",
    wayHint:
      "Decides which kept payment method is charged. If customers may not choose another one, they pay through this one.",
    chooseWay: "Choose the payment provider",
    month: "Month",
    year: "Year",
    address: "Own billing address",
    addressHint: "Otherwise the payment provider gets the address of the account.",
    keep: "Save payment method",
    add: "Add a payment method",
    addWith: (provider: string) => `Add with ${provider}`,
    edit: "Change payment method",
    prefer: "Charge by default",
    question: (method: string) => `Remove ${method}?`,
    consequence: "It is not charged any more.",
    pending: "Your bank is confirming the payment method. It appears here as soon as that is done.",
    failed: "The payment method could not be saved. Please try again or choose another one.",
  },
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
  providerUnavailable: "The form of the payment provider cannot be loaded. Please try again later.",
  loading: "Loading…",
  /** What a page tells before its scripts have started: that a press is kept, or that they never will. */
  early: {
    held: "This page is still loading. What you pressed will be done as soon as it is ready.",
    stuck:
      "The buttons and forms on this page do not work, as its JavaScript could not be loaded or is turned off in your browser.",
  },
  yes: "Yes",
  no: "No",
  none: "None",
  /** Stands where nobody has answered yet, which is no answer. */
  notGiven: "Not given",
  optional: "optional",
  /** A choice that has not been made yet. */
  choose: "Please choose",
  /** Stands in the empty field for a secret that is stored and never shown. */
  stored: "Stored – type a new one to replace it",
  error: "Error",
  reveal: "Show what is typed",
  nothing: "There is nothing here yet.",
  notFound: "Nothing was found.",
  missingPage: { title: "Page not found", text: "This page does not exist, or it belongs to another account." },
  forbiddenPage: { title: "No access", text: "You do not have permission to see this." },
  einvoice: {
    title: "E-invoices",
    /** One of them, of one document. */
    file: "E-invoice",
    format: "Invoices arrive as",
    /** What an account receives that has not chosen, by the name of what the operator sends. */
    usual: (format: string) => `As usual: ${format}`,
    leitwegId: "Leitweg-ID",
    leitwegIdHint: "Only public buyers in Germany have one, and they give it out.",
    reference: "Buyer reference",
    referenceHint: "What invoices name so that they reach the right desk, such as an order number.",
    peppol: "Receives through Peppol",
    peppolScheme: "Scheme",
    peppolValue: "Peppol ID",
    peppolHint: "With the Peppol ID under which the account is registered at its access point.",
    ubl: "XML (UBL)",
    cii: "XML (CII)",
  },
  country: "Country or region",
  street: "Street address",
  /** Where the city is part of it. */
  address: "Address",
  /** Beside a part of an address that is still empty. Nobody can know that every address has it. */
  usualPart: "Most addresses in this country have it.",
  phoneHint: "As it is dialled in the country of the address, or with + and the country calling code.",
  /** How a number without a calling code was understood. */
  phoneRead: (number: string) => `Will be saved as ${number}.`,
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
    stale: "New messages cannot be loaded at the moment. We keep trying.",
    stars: (count: string): string => `${count} of 5 stars`,
    edited: "Edited",
    formerNumbers: "Former numbers",
  },
  /** A project, as both sides see it. */
  project: {
    progress: (done: string, tasks: Count): string =>
      plural(tasks, { one: `${done} of ${tasks.text} task done`, other: `${done} of ${tasks.text} tasks done` }),
    noTasks: "No tasks yet",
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
    kept: "Your browser keeps this text until you send it.",
  },
  /** Another plan, another term or other options for a running service. */
  change: {
    cycle: "Billed",
    dueNow: "Due now",
    plans: "Plans and terms",
    plan: "Plan",
    after: "Price from then on",
    none: "There is no other plan or term for this service.",
    choose: "Change",
    question: (plan: string, cycle: string) => `Change to ${plan} (${cycle})?`,
    atOnce: "The change is made at once. There is nothing to pay now.",
    options: "Options",
    priced: (name: string, price: string) => `${name} (${price})`,
    each: (price: string) => `${price} each`,
  },
  /** Files that come with a message. There can always be several. */
  files: {
    add: "Add files",
    remove: (name: string): string => `Remove ${name}`,
    hint: (most: string, size: string, types: string): string =>
      `Up to ${most} files with at most ${size} each: ${types}.`,
    drop: "You can also drop them here, or paste a picture into the text.",
    choose: "Choose a file",
    one: (size: string): string => `At most ${size}.`,
  },
  /** Why something could not be shown or done, apart from the rules. */
  failure: {
    title: "Something went wrong",
    invalid: "Something in the form is not right. Please check what you entered.",
    tooLarge: "What you sent is too large.",
    outdated: "This page is from before an update. Load it again to go on.",
    unreachable: "The server could not be reached. Please check your connection and try again.",
    broken: "Something went wrong on our side. Please try again later.",
  },
  problem: (format: Format): Cases<Problem> => ({
    Missing: () => "Please fill this in.",
    TooShort: ({ least }) =>
      plural(format.count(least), {
        one: `Enter at least ${format.number(least)} character.`,
        other: `Enter at least ${format.number(least)} characters.`,
      }),
    TooLong: ({ most }) =>
      plural(format.count(most), {
        one: `Enter at most ${format.number(most)} character.`,
        other: `Enter at most ${format.number(most)} characters.`,
      }),
    TooFew: ({ least }) =>
      plural(format.count(least), {
        one: `At least ${format.number(least)} entry is needed.`,
        other: `At least ${format.number(least)} entries are needed.`,
      }),
    TooMany: ({ most }) =>
      plural(format.count(most), {
        one: `No more than ${format.number(most)} entry is possible.`,
        other: `No more than ${format.number(most)} entries are possible.`,
      }),
    TooSmall: ({ least }) => `Enter ${format.number(least)} or more.`,
    OutOfRange: ({ least, most }) => `Enter a number from ${format.number(least)} to ${format.number(most)}.`,
    NotPositive: () => "Enter more than zero.",
    NotWhole: () => "Enter a whole number.",
    NotNumber: () => `Enter a number, such as ${format.number(1234.5)}.`,
    Misshapen: ({ shape: expected }) => shape[expected],
    Unknown: () => "This cannot be used here.",
  }),
};
export type Common = typeof common;
