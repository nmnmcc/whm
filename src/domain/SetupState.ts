/** What is set up besides the rules of the operator, as short as the first page of the settings says it. */
import { Schema } from "effect";

import { CaptchaKind } from "./Captcha.ts";
import { ModuleName } from "./Modules.ts";
import { SettingsVersion } from "./SettingsVersions.ts";
import { CurrencyCode } from "./Text.ts";

const Names = Schema.Array(ModuleName);

export const SetupState = Schema.Struct({
  /** The version of the rules that holds, and how many rules wait in the draft. */
  version: SettingsVersion,
  drafts: Schema.Int,

  /** The payment providers, registrars, tax authorities and access points that are in use. */
  gateways: Names,
  registrars: Names,
  authorities: Names,
  accessPoints: Names,
  /** Whether customers find the pages closed. */
  isClosed: Schema.Boolean,
  /** How many mailboxes are read, and how many accounts send. */
  mailboxes: Schema.Struct({ read: Schema.Int, sending: Schema.Int }),
  /** The services with which customers can sign in, and the programs in which they sign in from here, by name. */
  signIns: Schema.Array(Schema.String),
  /** How many programs and channels are told of what happens. */
  hooks: Schema.Int,
  /** How many connections do not work, or wait for somebody's consent. */
  broken: Schema.Int,

  customFields: Schema.Int,
  /** How many texts of the pages are in the words of the operator, in all languages together. */
  ownWords: Schema.Int,
  /** The next number of each kind of document that has numbers of its own, as a document of today shows it. */
  numbers: Schema.Array(Schema.String),
  /** The default currency comes first. */
  currencies: Schema.Array(CurrencyCode),
  taxRules: Schema.Int,
  projectStatuses: Schema.Int,
  taskLists: Schema.Int,
  /** How many customers recommend the operator, and how many projects are not done. */
  affiliates: Schema.Int,
  projects: Schema.Int,
  blocks: Schema.Int,
  captcha: CaptchaKind,
  /** How many plugins are on, and how many there are. */
  plugins: Schema.Struct({ on: Schema.Int, all: Schema.Int }),
  departments: Schema.Int,
  ticketStatuses: Schema.Int,
  ticketRules: Schema.Int,
  mailFilters: Schema.Int,
  /** Whether mails are sent at all. Otherwise they are only written down. */
  sendsMails: Schema.Boolean,
  /** How many messages of wsctl have words of the operator, and how many the operator has written besides. */
  templates: Schema.Struct({ changed: Schema.Int, own: Schema.Int }),
  /** How many files are kept for customers and pages, wherever they lie. */
  files: Schema.Int,
  /** The administrators, their roles and the keys of programs, for those who may see them. */
  staff: Schema.NullOr(Schema.Struct({ admins: Schema.Int, roles: Schema.Int, keys: Schema.Int })),
});
export type SetupState = typeof SetupState.Type;
