import { type Count, pluralOf } from "../../../Plural.ts";

/** Whether wsctl is well, and the first steps of a new installation. */
const plural = pluralOf("en");

export const health = {
  health: {
    well: "Everything in order",
    fine: "In order",
    check: {
      ServerSilent: "Servers",
      DailyWorkLate: "Daily work",
      JobsWaiting: "Waiting time of jobs",
      MailsOnlyLogged: "Mail server",
      MailsNotSent: "Sending of mails",
      MailsReturned: "Delivery of mails",
      WorkFailed: "Completion of jobs",
      SystemSilent: "Connected systems",
      UseUnknown: "Use of services",
      FilesUnavailable: "Files to download",
      HookFailing: "Notifications",
      KeyEnding: "API keys",
      SecretEnding: "Credentials of connections",
      TestMode: "Payment providers and registrars",
      BackupLate: "Backups",
      DiskFull: "Disk space",
      MailServerClosed: "Access to the mail server",
      SenderUnproven: "SPF and DMARC",
      ProxyUnknown: "Web server in front of wsctl",
      ClocksApart: "Clocks",
      OneStepOnly: "Two-step sign-in with full access",
      TaskHeldBack: "Limits of the daily tasks",
    },
    ServerSilent: (name: string, checks: string, moment: string) =>
      `Server ${name} not available since ${moment}: ${checks}`,
    DailyWorkLate: {
      never: "Daily work never done; no invoices, reminders or suspensions until then",
      since: (moment: string) => `Daily work last done on ${moment}; no invoices, reminders or suspensions since`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, {
        one: `${jobs.text} job waiting since ${moment}`,
        other: `${jobs.text} jobs waiting, the oldest since ${moment}`,
      }),
    MailsOnlyLogged: "No mail server; mails only in the log of the program",
    MailsNotSent: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} mail of the last 7 days not sent`,
        other: `${mails.text} mails of the last 7 days not sent`,
      }),
    MailsReturned: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} mail of the last 7 days came back`,
        other: `${mails.text} mails of the last 7 days came back`,
      }),
    WorkFailed: (jobs: Count) => plural(jobs, { one: `${jobs.text} failed job`, other: `${jobs.text} failed jobs` }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, {
        one: `${name} without an answer; ${calls.text} failed call within a day`,
        other: `${name} without an answer; ${calls.text} failed calls within a day`,
      }),
    UseUnknown: (services: Count) =>
      plural(services, {
        one: `Use of ${services.text} service unknown for two days, not invoiced until its server reports it`,
        other: `Use of ${services.text} services unknown for two days, not invoiced until their servers report it`,
      }),
    FilesUnavailable: (files: Count) =>
      plural(files, {
        one: `${files.text} file not available for download`,
        other: `${files.text} files not available for download`,
      }),
    HookFailing: (name: string, moment: string) => `Notification “${name}” not delivered since ${moment}`,
    KeyEnding: {
      soon: (name: string, owner: string, moment: string) => `API key “${name}” of ${owner} expires on ${moment}`,
      over: (name: string, owner: string, moment: string) => `API key “${name}” of ${owner} expired on ${moment}`,
    },
    SecretEnding: {
      soon: (name: string, day: string) => `Credentials of ${name} expire on ${day}`,
      over: (name: string, day: string) => `Credentials of ${name} expired on ${day}`,
    },
    TestMode: (name: string) => `${name} in test mode`,
    BackupLate: {
      never: "No backup yet; one planned every day",
      since: (moment: string) => `Last backup on ${moment}; one planned every day`,
    },
    TaskHeldBack: (task: string, count: string, limit: string) =>
      `${task}: ${count} entries, limit ${limit}; waiting for approval`,
    OneStepOnly: (admins: Count) =>
      plural(admins, {
        one: `${admins.text} administrator with full access signs in with a password alone`,
        other: `${admins.text} administrators with full access sign in with a password alone`,
      }),
    DiskFull: (free: string, size: string) => `Only ${free} of ${size} free on the disk with the files of wsctl`,
    MailServerClosed: (server: string, detail: string) => `No access to the mail server ${server} (${detail})`,
    SenderUnproven: (domain: string, records: string) => `No record for ${records} in the DNS of ${domain}`,
    ProxyUnknown: "Web server in front of wsctl missing in WSCTL_TRUSTED_PROXIES; all visitors share one address",
    ClocksApart: (seconds: Count) =>
      plural(seconds, {
        one: `Clocks of wsctl and its database ${seconds.text} second apart`,
        other: `Clocks of wsctl and its database ${seconds.text} seconds apart`,
      }),
    copy: "Copy as JSON",
    download: "Download (JSON)",
    checkAgain: "Check again",
    checked: "All systems checked",
    systems: "Connected systems",
    part: "Component",
    unasked: "Not checked yet",
    day: "Last 24 hours",
    silent: (slots: Count) =>
      plural(slots, {
        one: `No answer in ${slots.text} half hour of the last 24 hours`,
        other: `No answer in ${slots.text} half hours of the last 24 hours`,
      }),
    response: "Response time",
    checkedAt: "Last check",
    at: (server: string, part: string) => `${server}: ${part}`,
    wrong: "Problem",
    value: "Value",
    lastTime: "Last time",
    waiting: (jobs: Count) => plural(jobs, { one: `${jobs.text} waiting`, other: `${jobs.text} waiting` }),
    sized: (value: string, detail: string) => `${value}, ${detail}`,
    vitals: "This installation",
    engine: "Runtime",
    commit: "Commit",
    disk: "Free disk space",
    ofDisk: (free: string, size: string) => `${free} of ${size}`,
    dailyWork: "Last daily work",
    noDailyWork: "Never",
    database: "Size of the database",
    attachments: "Attachments",
    files: (files: Count, size: string) =>
      plural(files, { one: `${files.text} file, ${size}`, other: `${files.text} files, ${size}` }),
    jobs: "Waiting jobs",
    lastBackup: "Last backup",
    noBackup: "None",
    planBackups: "Set up backups",
    lastUpdate: "Last update",
    fromTo: (from: string | null, to: string) => (from === null ? `the plugins of ${to}` : `from ${from} to ${to}`),
    backupBefore: "Backup before the last update",
  },
  first: {
    all: "All steps",
    done: "Done",
    later: "Optional",
    open: "Open",
    ready: "No required steps open",
    left: (steps: Count) =>
      plural(steps, { one: `${steps.text} required step open`, other: `${steps.text} required steps open` }),
    go: "Show first steps",
    step: {
      company: "Company",
      security: "Two-step sign-in",
      mail: "Mails",
      taxes: "Taxes",
      currencies: "More currencies",
      payment: "Payment methods",
      server: "Servers",
      product: "Products",
      registrar: "Registrars",
      extensions: "Domain extensions",
      colleagues: "Staff",
      order: "First order",
    },
  },
};
