import { type Count, pluralOf } from "../../../Plural.ts";

/** Whether wsctl is well, and the first steps of a new installation. */
const plural = pluralOf("en");

export const health = {
  health: {
    well: "Everything that wsctl looks at is fine.",
    fine: "What is fine",
    check: {
      ServerSilent: "Servers are available",
      DailyWorkLate: "The daily work runs",
      JobsWaiting: "Jobs are done in time",
      MailsOnlyLogged: "A mail server is set up",
      MailsNotSent: "Mails leave",
      MailsReturned: "Mails arrive",
      WorkFailed: "No work was given up",
      SystemSilent: "Other systems answer",
      UseUnknown: "It is known what services use",
      HookFailing: "Notifications arrive",
      KeyEnding: "No API key is about to end",
      TestMode: "Payment providers and registrars do real work",
      BackupLate: "Backups are made",
      DiskFull: "The disk has room",
      MailServerClosed: "The mail server lets wsctl in",
      SenderUnproven: "The domains that mails come from have SPF and DMARC",
      ProxyUnknown: "The web server in front of wsctl is known",
      ClocksApart: "The clocks of wsctl and its database agree",
      OneStepOnly: "Whoever may do everything signs in with two steps",
    },
    ServerSilent: (name: string, checks: string, moment: string) =>
      `wsctl has not been able to connect to server ${name} since ${moment}: ${checks}.`,
    DailyWorkLate: {
      never:
        "The daily work has never been done. Nothing is invoiced, reminded of or suspended until it is. Is wsctl running all the time?",
      since: (moment: string) =>
        `The daily work was last done on ${moment}. Nothing is invoiced, reminded of or suspended until it is done again. Is wsctl running all the time?`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, {
        one: `${jobs.text} job has been waiting since ${moment}. Is wsctl running all the time?`,
        other: `${jobs.text} jobs have been waiting, the oldest since ${moment}. Is wsctl running all the time?`,
      }),
    MailsOnlyLogged:
      "No mail server is set up. Mails are only written into the log of the program. Add a mail account that sends, or have whoever runs wsctl set WSCTL_SMTP_HOST.",
    MailsNotSent: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} mail of the last seven days did not leave.`,
        other: `${mails.text} mails of the last seven days did not leave.`,
      }),
    MailsReturned: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} mail of the last seven days came back.`,
        other: `${mails.text} mails of the last seven days came back.`,
      }),
    WorkFailed: (jobs: Count) =>
      plural(jobs, {
        one: `${jobs.text} piece of work was given up.`,
        other: `${jobs.text} pieces of work were given up.`,
      }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, {
        one: `${name} did not answer the last time, and ${calls.text} time within a day.`,
        other: `${name} did not answer the last time, and ${calls.text} times within a day.`,
      }),
    UseUnknown: (services: Count) =>
      plural(services, {
        one: `For two days nobody has told how much ${services.text} service uses that is paid for by its use. None of it can be invoiced until the server of the service tells it.`,
        other: `For two days nobody has told how much ${services.text} services use that are paid for by their use. None of it can be invoiced until the servers of the services tell it.`,
      }),
    HookFailing: (name: string, moment: string) => `The notification “${name}” has not arrived since ${moment}.`,
    KeyEnding: {
      soon: (name: string, owner: string, moment: string) =>
        `The API key “${name}” of ${owner} ends on ${moment}. Programs that use it can do nothing from then on. Replace it in time.`,
      over: (name: string, owner: string, moment: string) =>
        `The API key “${name}” of ${owner} ended on ${moment}. Programs that use it can do nothing. Replace it, or remove it if nobody needs it any more.`,
    },
    TestMode: (name: string) => `${name} is in test mode. Nothing that goes through it is real.`,
    BackupLate: {
      never: "wsctl has not made a backup yet, though it should make one every day.",
      since: (moment: string) => `The last backup was made on ${moment}. There should be one every day.`,
    },
    OneStepOnly: (admins: Count) =>
      plural(admins, {
        one: `${admins.text} administrator may do everything and signs in with a password alone.`,
        other: `${admins.text} administrators may do everything and sign in with a password alone.`,
      }),
    DiskFull: (free: string, size: string) =>
      `Only ${free} of ${size} are free on the disk that has the files of wsctl. Once it is full, uploads fail, and a database on the same disk stops.`,
    MailServerClosed: (server: string, detail: string) =>
      `The mail server ${server} does not let wsctl in (${detail}). Each mail is tried again for about three hours. Have whoever runs wsctl look at WSCTL_SMTP_HOST and the variables beside it.`,
    SenderUnproven: (domain: string, records: string) =>
      `The DNS of ${domain}, from which mails come, has no record for ${records}. Other mail servers may refuse these mails or treat them as spam.`,
    ProxyUnknown:
      "WSCTL_TRUSTED_PROXIES does not name the web server in front of wsctl. All visitors seem to come from one address, so that a few failed sign-ins lock everybody out. Have whoever runs wsctl set it.",
    ClocksApart: (seconds: Count) =>
      plural(seconds, {
        one: `The clocks of wsctl and its database are ${seconds.text} second apart. One of them is wrong, and with it codes for signing in, links and the times of work. Have both machines take their time from the network.`,
        other: `The clocks of wsctl and its database are ${seconds.text} seconds apart. One of them is wrong, and with it codes for signing in, links and the times of work. Have both machines take their time from the network.`,
      }),
    copy: "Copy as JSON",
    download: "Download (JSON)",
    vitals: "What wsctl runs on",
    engine: "Runs on",
    commit: "Commit",
    disk: "Free on the disk",
    ofDisk: (free: string, size: string) => `${free} of ${size}`,
    dailyWork: "Last daily work",
    noDailyWork: "Not done yet",
    database: "Size of the database",
    attachments: "Attachments",
    files: (files: Count, size: string) =>
      plural(files, { one: `${files.text} file, ${size}`, other: `${files.text} files, ${size}` }),
    jobs: "Jobs that wait",
    lastBackup: "Last backup",
    noBackup: "None yet",
    lastUpdate: "Last update",
    fromTo: (from: string | null, to: string) => (from === null ? `the plugins of ${to}` : `from ${from} to ${to}`),
    backupBefore: "Backup made before it",
    backups: {
      unplanned:
        "wsctl makes no backups as long as nobody has said where they go. Until then, the database, the directory of the attachments and the secret key belong into yours.",
      planned:
        "A backup of wsctl has the database and the attachments that lie on its machine. The secret key is not in it, so keep a copy of that elsewhere.",
      plan: "Set up backups",
    },
  },
  first: {
    intro:
      "From an empty installation to the first order. A step is done once there is what it is about, and you can come back to any of them later.",
    all: "All steps",
    done: "Done",
    later: "When you need it",
    open: "Still to do",
    ready: "Customers can come. Everything that they need is there.",
    left: (steps: Count) =>
      plural(steps, {
        one: `${steps.text} step is left until customers can come.`,
        other: `${steps.text} steps are left until customers can come.`,
      }),
    go: "Show the first steps",
    step: {
      company: {
        title: "The company",
        text: "Its name, address and e-mail address are printed on invoices and in mails.",
      },
      security: {
        title: "A second step for signing in",
        text: "Whoever may do everything should need more than a password before the credentials of your servers are here.",
      },
      mail: {
        title: "Mails",
        text: "The account or server through which wsctl sends its mails. A test shows whether they arrive.",
      },
      taxes: {
        title: "Taxes",
        text: "Only if you charge them: switch them on in the settings, and add a rule for each tax.",
      },
      currencies: {
        title: "More currencies",
        text: "Prices can be in several currencies. The one from the installation is there already.",
      },
      payment: {
        title: "A way to pay",
        text: "At least one way for your customers to pay. Others can follow at any time.",
      },
      server: {
        title: "A server",
        text: "If a panel shall set up accounts. Without a server, staff do that by hand.",
      },
      product: {
        title: "A product",
        text: "What you sell, with its price. It is in the store at once.",
      },
      registrar: {
        title: "A registrar",
        text: "If you sell domains. Without a registrar, staff register each one by hand.",
      },
      extensions: {
        title: "Domain extensions",
        text: "Each extension that you sell, with its prices.",
      },
      colleagues: {
        title: "Colleagues",
        text: "A role says what somebody may see and do. Each colleague gets a mail to choose a password.",
      },
      order: {
        title: "The first order",
        text: "Order something in your own store and pay in test mode, to see what your customers will see.",
      },
    },
  },
};
