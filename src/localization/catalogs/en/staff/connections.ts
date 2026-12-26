import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

/** All connections with other systems in one list, and what can be connected. */
export const connections = {
  type: "Type",
  service: "Service",
  kinds: {
    gateway: "Payments",
    registrar: "Domains",
    mail: "Mail",
    hook: "Notifications",
    signIn: "Sign-in",
    accessPoint: "E-invoices",
    authority: "Tax",
  },
  states: { good: "Working", failing: "Failing", ending: "Expires soon", waits: "Waits for consent", off: "Off" },
  problems: "Problems",
  /** Those that are off. */
  allOff: "Off",
  find: "Name or service",
  lastDays: (count: Count) => plural(count, { one: `Last ${count.text} day`, other: `Last ${count.text} days` }),
  /** What is read out for the bars of the last days. */
  days: {
    good: (count: Count) =>
      plural(count, { one: `${count.text} day without failures`, other: `${count.text} days without failures` }),
    failed: (count: Count) =>
      plural(count, { one: `${count.text} day with failures`, other: `${count.text} days with failures` }),
    unused: (count: Count) => plural(count, { one: `${count.text} day unused`, other: `${count.text} days unused` }),
  },
  succeededAt: "Last success",
  test: "Test",
  testAll: "Test all",
  works: (name: string) => `${name} works`,
  fails: (name: string) => `${name} does not work`,
  sent: "Test sent",
  untried: (name: string) => `No test available for ${name}`,
  tested: (count: Count) =>
    plural(count, { one: `${count.text} connection tested`, other: `${count.text} connections tested` }),
  none: "No connections",
  required: "Required",
  mailAccess: "Password, API key or consent",
  address: "Address",
  existing: "Connected",
  add: "Set up",
  uses: { sends: "Sends mails", reads: "Reads mails" },
  callsToday: "Calls today",
  unanswered: "Unanswered today",
  averageTime: "Average time",
  mode: "Mode",
  modes: { live: "Live", test: "Test" },
  lastTest: "Last test",
  passed: "Passed",
  untested: "No test yet",
  configuration: "Configuration",
  noticesTo: "Address for notifications",
  /** The secrets that are stored, such as keys. */
  secrets: "Credentials",
  changedAt: "Entered",
  changedBy: "Entered by",
  endsOn: "Valid until",
  validUntil: (day: string) => `Credentials valid until ${day}`,
  replace: "Replace",
  replacing: (secret: string) => `Replace ${secret}`,
  newSecret: "New value",
  /** A secret that wsctl has made, and that another program has as well. */
  shared: {
    signing: "Signing secret",
    client: "Client secret",
    createdBy: "Created by",
    replacing: "Replace secret",
    former: "Former secret",
    end: "End now",
    ending: "End former secret",
    onlyOnce: "Shown only once",
    kept: "Done",
  },
  application: "Application",
  /** For how long notifications count that were signed with the former secret. */
  former: { label: "Former value", now: "Invalid at once", hour: "Valid for 1 hour", day: "Valid for 1 day" },
  formerUntil: (moment: string) => `Former value valid until ${moment}`,
  calls: "Calls",
  noCalls: "No calls",
};
