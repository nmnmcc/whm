/**
 * The outside systems wsctl speaks to, and what each of them has to be told.
 * Forms are drawn from these schemas, and what is stored is checked by them.
 */
import { Array, Option, pipe, Schema, SchemaAST, SchemaIssue, String, Struct } from "effect";

import { expects, secretly } from "./Problem.ts";
import { Line, OptionalLine } from "./Text.ts";
import { TranslatedBody } from "./Translated.ts";
import type { DomainExtra } from "./Vocabulary.ts";
import type { RecordKind } from "./Zone.ts";

/** A secret of the operator at another system. It is stored sealed and never shown again. */
export const Secret = Schema.Redacted(Schema.String).check(
  secretly((text) => text !== "", { expected: "a secret", problem: { _tag: "Missing" } }),
);

const Whole = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000 }));
const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000_000 }));

/** What is asked of Proxmox for one type of guest alone. */
export const onlyFor = {
  template: "lxc",
  clone: "qemu",
  diskGigabytes: "lxc",
  bridge: "lxc",
  cloudInit: "qemu",
} as const;

/** Which of it such a guest cannot do without. What it is made from may be left to an option of the customer. */
export const neededBy = ["diskGigabytes", "bridge"] as const satisfies ReadonlyArray<keyof typeof onlyFor>;

const absent = (setting: keyof typeof onlyFor) => ({
  path: [setting],
  issue: new SchemaIssue.MissingKey(undefined),
});

/**
 * A reseller's own domain at DirectAdmin is at the main address of the server,
 * and a reseller at Plesk is made without a website: neither can be told the
 * address of a product.
 */
const unaddressedReseller = Schema.makeFilter(
  ({ ip, reseller }: { readonly ip: string; readonly reseller: boolean }) =>
    !reseller || ip === "" || { path: ["ip"], issue: "no IP address for a reseller" },
  { expected: "no IP address for a reseller", problem: { _tag: "Unknown" } },
);

/**
 * What an option can limit at a panel besides the plan, and in which unit an
 * option tells it: gigabytes, a number, or whether it is allowed. An option
 * that tells `unlimited` lifts the limit.
 */
export const limits = {
  disk: "gigabytes",
  traffic: "gigabytes",
  domains: "count",
  subdomains: "count",
  parkedDomains: "count",
  mailboxes: "count",
  forwarders: "count",
  mailingLists: "count",
  autoresponders: "count",
  databases: "count",
  ftpAccounts: "count",
  anonymousFtp: "switch",
  cgi: "switch",
  php: "switch",
  shell: "switch",
  cron: "switch",
  ssl: "switch",
  spamFilter: "switch",
  dnsControl: "switch",
  systemInfo: "switch",
} as const;
export type Limit = keyof typeof limits;

/** What can be done to a virtual machine besides making, changing and ending it. */
export const MachineAction = Schema.Literals(["start", "shutdown", "reboot", "reinstall"]);
export type MachineAction = typeof MachineAction.Type;

/** A part of a panel that customers can be signed in to directly, instead of its first page. */
export const Shortcut = Schema.Literals(["mail", "webmail", "files", "databases", "backups", "domains"]);
export type Shortcut = typeof Shortcut.Type;

/** The name under which options give a panel its add-on plans: every option whose name at the panel begins with it. */
export const addonPrefix = "addon";

/** WHM limits the disk and the traffic of a reseller only together. */
const resourcesTogether = Schema.makeFilter(
  ({
    resellerDiskGigabytes: disk,
    resellerTrafficGigabytes: traffic,
  }: {
    readonly resellerDiskGigabytes: number | null;
    readonly resellerTrafficGigabytes: number | null;
  }) =>
    (disk === null) === (traffic === null) || {
      path: [disk === null ? "resellerDiskGigabytes" : "resellerTrafficGigabytes"],
      issue: new SchemaIssue.MissingKey(undefined),
    },
  { expected: "limits of both disk and traffic", problem: { _tag: "Missing" } },
);

/**
 * Panels and hypervisors, with what a product tells them about its accounts.
 * Where `lists` is true, all accounts of a server can be read and compared
 * with the services, and where `signsIn` is, staff can be signed in to the
 * panel; `plan` is the setting that names the plan of an account. Where
 * `keyAlone` is, a secret key lets a program in, which elsewhere belongs to
 * a user. Where `choosesPasswords` is, the panel chooses a new password when
 * it is asked for one, and takes none from outside.
 * Options of a product may set what `options` names: settings, which they
 * override, and `limits`. `actions` is what staff, and customers where the
 * operator allows it, can do to a machine.
 */
export const panels = {
  cpanel: {
    label: "cPanel & WHM",
    lists: true,
    signsIn: true,
    shortcuts: ["mail", "webmail", "files", "databases", "backups", "domains"],
    plan: "package",
    settings: Schema.Struct({
      package: Line,
      dedicatedIp: Schema.Boolean,
      reseller: Schema.Boolean,
      /** What a reseller may have in all, its own accounts with those of its customers. Without a number, no limit. */
      resellerAccounts: Schema.NullOr(Whole),
      resellerDiskGigabytes: Schema.NullOr(Whole),
      resellerTrafficGigabytes: Schema.NullOr(Whole),
      /** Whether a reseller may give its customers more disk and traffic than it has. */
      oversell: Schema.Boolean,
      /** Whether the zone of the domain stays in its DNS when the account is deleted. */
      keepDns: Schema.Boolean,
    }).check(resourcesTogether),
    options: [
      "package",
      "disk",
      "traffic",
      "domains",
      "subdomains",
      "parkedDomains",
      "mailboxes",
      "mailingLists",
      "databases",
      "ftpAccounts",
      "cgi",
      "shell",
    ],
    actions: [],
  },
  directadmin: {
    label: "DirectAdmin",
    lists: true,
    signsIn: true,
    plan: "package",
    settings: Schema.Struct({ package: Line, ip: OptionalLine, reseller: Schema.Boolean }).check(unaddressedReseller),
    options: [
      "package",
      "disk",
      "traffic",
      "domains",
      "subdomains",
      "parkedDomains",
      "mailboxes",
      "forwarders",
      "mailingLists",
      "autoresponders",
      "databases",
      "ftpAccounts",
      "anonymousFtp",
      "cgi",
      "php",
      "shell",
      "cron",
      "ssl",
      "spamFilter",
      "dnsControl",
      "systemInfo",
    ],
    actions: [],
  },
  enhance: {
    label: "Enhance",
    lists: true,
    plan: "plan",
    settings: Schema.Struct({ plan: Line }),
    options: ["plan"],
    actions: [],
  },
  hestiacp: {
    label: "HestiaCP",
    lists: true,
    plan: "package",
    settings: Schema.Struct({ package: Line, ip: OptionalLine }),
    options: ["package"],
    actions: [],
  },
  interworx: {
    label: "InterWorx",
    lists: true,
    keyAlone: true,
    plan: "package",
    settings: Schema.Struct({ package: Line, ip: OptionalLine }),
    options: [
      "package",
      "disk",
      "traffic",
      "domains",
      "subdomains",
      "parkedDomains",
      "mailboxes",
      "forwarders",
      "autoresponders",
      "databases",
      "ftpAccounts",
      "cgi",
      "cron",
      "ssl",
      "dnsControl",
    ],
    actions: [],
  },
  plesk: {
    label: "Plesk",
    lists: true,
    signsIn: true,
    keyAlone: true,
    plan: "plan",
    settings: Schema.Struct({ plan: Line, ip: OptionalLine, reseller: Schema.Boolean }).check(unaddressedReseller),
    options: ["plan", addonPrefix],
    actions: [],
  },
  virtualmin: {
    label: "Virtualmin",
    lists: true,
    plan: "plan",
    settings: Schema.Struct({ plan: Line }),
    options: ["plan", "disk", "traffic", "domains", "parkedDomains", "mailboxes", "forwarders", "databases"],
    actions: [],
  },
  proxmox: {
    label: "Proxmox VE",
    lists: false,
    plan: null,
    options: [
      "node",
      "guest",
      "template",
      "clone",
      "cores",
      "memoryMegabytes",
      "diskGigabytes",
      "storage",
      "bridge",
      "cloudInit",
      "start",
    ],
    actions: ["start", "shutdown", "reboot", "reinstall"],
    settings: Schema.Struct({
      node: Line,
      guest: Schema.Literals(["lxc", "qemu"]),
      /** The template volume of containers. */
      template: OptionalLine,
      /** The ID of the virtual machine to clone. */
      clone: Schema.NullOr(Whole),
      cores: Whole,
      memoryMegabytes: Whole,
      /** Virtual machines keep the disk of their template, and its network. */
      diskGigabytes: Schema.NullOr(Whole),
      storage: Line,
      bridge: OptionalLine,
      /** Whether the template of a virtual machine has a drive for cloud-init. */
      cloudInit: Schema.Boolean,
      start: Schema.Boolean,
    }).check(
      Schema.makeFilter(
        (settings) =>
          Array.flatMap(neededBy, (setting) =>
            onlyFor[setting] === settings.guest && (settings[setting] === null || settings[setting] === "")
              ? [absent(setting)]
              : [],
          ),
        { expected: "a disk and a bridge for a container", problem: { _tag: "Missing" } },
      ),
    ),
  },
  virtualizor: {
    label: "Virtualizor",
    lists: false,
    plan: null,
    options: ["planId", "osId", "serverId", "ips", "cores", "memoryMegabytes", "disk", "traffic"],
    actions: ["start", "shutdown", "reboot", "reinstall"],
    settings: Schema.Struct({
      /** The plan gives a machine all that the product does not set. */
      planId: Whole,
      /** The template of the operating system. */
      osId: Whole,
      /** The server where machines are made. The master is 0. */
      serverId: Count,
      /** How many IPv4 addresses a machine gets. */
      ips: Count,
      cores: Schema.NullOr(Whole),
      memoryMegabytes: Schema.NullOr(Whole),
    }),
  },
  solusvm1: {
    label: "SolusVM 1",
    lists: false,
    plan: null,
    options: ["planName", "osTemplate"],
    actions: ["start", "shutdown", "reboot", "reinstall"],
    settings: Schema.Struct({
      /** The kind of machines. The node, the plan and the template are of the same kind. */
      virtualization: Schema.Literals(["openvz", "xen", "xen hvm", "kvm"]),
      /** The node where machines are made, by its name, or else a group of nodes, of which SolusVM chooses one. */
      node: OptionalLine,
      nodeGroup: Schema.NullOr(Whole),
      /** SolusVM knows plans by their names. */
      planName: Line,
      /** The file name of the template, without its extension. */
      osTemplate: Line,
      /** How many IPv4 addresses a machine gets. */
      ips: Whole,
    }).check(
      Schema.makeFilter(
        ({ node, nodeGroup }) =>
          node !== "" || nodeGroup !== null || { path: ["node"], issue: new SchemaIssue.MissingKey(undefined) },
        { expected: "a node or a group of nodes", problem: { _tag: "Missing" } },
      ),
    ),
  },
  solusvm2: {
    label: "SolusVM 2",
    lists: false,
    keyAlone: true,
    choosesPasswords: true,
    plan: null,
    options: ["planId", "locationId", "osId"],
    actions: ["start", "shutdown", "reboot", "reinstall"],
    settings: Schema.Struct({
      /** The project of the operator's user in which machines are made. */
      projectId: Whole,
      planId: Whole,
      locationId: Whole,
      /** The image of the operating system. */
      osId: Whole,
    }),
  },
  hetzner: {
    label: "Hetzner Cloud",
    lists: false,
    keyAlone: true,
    choosesPasswords: true,
    plan: null,
    options: ["serverType", "image", "location"],
    actions: ["start", "shutdown", "reboot", "reinstall"],
    settings: Schema.Struct({ serverType: Line, image: Line, location: Line }),
  },
  pterodactyl: {
    label: "Pterodactyl",
    lists: false,
    keyAlone: true,
    plan: null,
    options: [
      "eggId",
      "dockerImage",
      "startup",
      "locationId",
      "memoryMegabytes",
      "swapMegabytes",
      "diskMegabytes",
      "cpuPercent",
      "io",
      "databases",
      "allocations",
      "backups",
    ],
    actions: ["start", "shutdown", "reboot", "reinstall"],
    settings: Schema.Struct({
      eggId: Whole,
      dockerImage: Line,
      startup: Line,
      /** The variables of the egg, as a JSON object. */
      environment: OptionalLine,
      /** Where a node is chosen for each server. */
      locationId: Whole,
      memoryMegabytes: Whole,
      /** -1 is no limit, 0 no swap. */
      swapMegabytes: Schema.Int.check(Schema.isBetween({ minimum: -1, maximum: 1_000_000_000 })),
      /** 0 is no limit, as for the processor. */
      diskMegabytes: Count,
      /** 100 for each core. */
      cpuPercent: Count,
      io: Schema.Int.check(Schema.isBetween({ minimum: 10, maximum: 1000 })),
      databases: Count,
      /** Ports besides the first one. */
      allocations: Count,
      backups: Count,
    }),
  },
} as const;

/** The setting that names the plan of an account, at panels where the operator sets up plans. */
export const planSetting = (panel: PanelName): string | null => panels[panel].plan;

/** What a product says whose accounts have a plan of the panel and nothing else. */
export const planNamed = (panel: PanelName, name: string): PanelPlan | null => {
  const named: Readonly<Record<PanelName, PanelPlan | null>> = {
    cpanel: {
      name: "cpanel",
      settings: {
        package: name,
        dedicatedIp: false,
        reseller: false,
        resellerAccounts: null,
        resellerDiskGigabytes: null,
        resellerTrafficGigabytes: null,
        oversell: false,
        keepDns: false,
      },
    },
    directadmin: { name: "directadmin", settings: { package: name, ip: "", reseller: false } },
    enhance: { name: "enhance", settings: { plan: name } },
    hestiacp: { name: "hestiacp", settings: { package: name, ip: "" } },
    interworx: { name: "interworx", settings: { package: name, ip: "" } },
    plesk: { name: "plesk", settings: { plan: name, ip: "", reseller: false } },
    virtualmin: { name: "virtualmin", settings: { plan: name } },
    proxmox: null,
    virtualizor: null,
    solusvm1: null,
    solusvm2: null,
    hetzner: null,
    pterodactyl: null,
  };
  return named[panel];
};

/**
 * A system that the operator has an account at. A form is filled in with
 * `shown`, which has no secrets, and sends `given`, from which a secret is
 * left out that shall stay.
 */
const connection = <Open extends Schema.Struct.Fields, Secrets extends Readonly<Record<string, typeof Secret>>>(
  label: string,
  open: Open,
  secrets: Secrets,
) => ({
  label,
  settings: Schema.Struct({ ...open, ...secrets }),
  shown: Schema.Struct(open),
  given: Schema.Struct({ ...open, ...Struct.map(secrets, Schema.optionalKey) }),
  secrets: Struct.keys(secrets),
});

/** Companies that register domains. */
export const registrars = {
  namecheap: connection(
    "Namecheap",
    {
      apiUser: Line,
      /** The account that the commands act on, if it is not that of the API user. */
      account: OptionalLine,
      /** The address of this installation that the registrar lets in. */
      clientIp: Line,
      sandbox: Schema.Boolean,
    },
    { apiKey: Secret },
  ),
  namesilo: connection("NameSilo", { sandbox: Schema.Boolean }, { apiKey: Secret }),
  resellerclub: connection(
    "ResellerClub",
    { resellerId: Line, customerId: Line, sandbox: Schema.Boolean },
    { apiKey: Secret },
  ),
} as const;

/** Authorize.net takes one currency for each account, one of these. Most of its accounts take US dollars. */
const AuthorizeNetCurrency = Schema.Literals([
  "USD",
  "AUD",
  "CAD",
  "CHF",
  "DKK",
  "EUR",
  "GBP",
  "NOK",
  "NZD",
  "PLN",
  "SEK",
  "ZAR",
]);

/** Ways to pay. A bank transfer has no name of its own, but one in each language. */
export const gateways = {
  authorizenet: connection(
    "Authorize.net",
    { apiLoginId: Line, currency: AuthorizeNetCurrency, sandbox: Schema.Boolean, keepMethods: Schema.Boolean },
    { transactionKey: Secret },
  ),
  banktransfer: connection("", { instructions: TranslatedBody }, {}),
  gocardless: connection("GoCardless", { sandbox: Schema.Boolean }, { accessToken: Secret, webhookSecret: Secret }),
  /** Whether payments are made in test mode follows from the key. */
  mollie: connection("Mollie", { keepMethods: Schema.Boolean }, { apiKey: Secret }),
  paypal: connection(
    "PayPal",
    { clientId: Line, webhookId: Line, sandbox: Schema.Boolean, keepMethods: Schema.Boolean },
    { secret: Secret },
  ),
  stripe: connection(
    "Stripe",
    {
      keepMethods: Schema.Boolean,
      /** With it, customers pay in a form of Stripe on the page. Without it, on a page of Stripe. */
      publishableKey: OptionalLine.check(Schema.isPattern(/^(pk_\w+)?$/, expects("publishable_key"))),
    },
    { secretKey: Secret, webhookSecret: Secret },
  ),
} as const;

/** Tax authorities that say whether a number is valid. Anyone may ask the one of the European Union. */
export const authorities = {
  hmrc: connection("HMRC", { clientId: Line, sandbox: Schema.Boolean }, { clientSecret: Secret }),
  vies: connection("VIES", {}, {}),
} as const;

/** Access points to Peppol, through which the operator sends e-invoices from the Peppol ID that one registered for them. */
export const accessPoints = {
  einvoicebe: connection("e-invoice.be", {}, { apiKey: Secret }),
} as const;

/** What processors notify wsctl of, by the names of these events there. The operator switches them on. */
export const notifications = {
  authorizenet: [
    "net.authorize.payment.authcapture.created",
    "net.authorize.payment.refund.created",
    "net.authorize.payment.void.created",
    "net.authorize.payment.fraud.held",
    "net.authorize.payment.fraud.approved",
    "net.authorize.payment.fraud.declined",
    "net.authorize.customer.deleted",
    "net.authorize.customer.paymentProfile.created",
    "net.authorize.customer.paymentProfile.updated",
    "net.authorize.customer.paymentProfile.deleted",
  ],
  // It sends all of its events, as nobody chooses them there.
  gocardless: [],
  paypal: [
    "PAYMENT.CAPTURE.COMPLETED",
    "PAYMENT.CAPTURE.PENDING",
    "PAYMENT.CAPTURE.DENIED",
    "PAYMENT.CAPTURE.DECLINED",
    "PAYMENT.CAPTURE.REFUNDED",
    "CUSTOMER.DISPUTE.CREATED",
    "CUSTOMER.DISPUTE.UPDATED",
    "CUSTOMER.DISPUTE.RESOLVED",
  ],
  stripe: [
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
    "payment_intent.processing",
    "payment_intent.succeeded",
    "payment_intent.payment_failed",
    "charge.refunded",
    "refund.created",
    "refund.updated",
    "setup_intent.succeeded",
    "payment_method.automatically_updated",
    "mandate.updated",
    "charge.dispute.created",
    "charge.dispute.updated",
    "charge.dispute.closed",
    "charge.dispute.funds_withdrawn",
    "charge.dispute.funds_reinstated",
  ],
} as const;

/** Where a processor sends them. */
export const notificationsPath = (gateway: string): `/${string}` => `/api/gateways/${gateway}/notifications`;

export const PanelName = Schema.Literals([
  "cpanel",
  "directadmin",
  "enhance",
  "hestiacp",
  "hetzner",
  "interworx",
  "plesk",
  "proxmox",
  "pterodactyl",
  "solusvm1",
  "solusvm2",
  "virtualizor",
  "virtualmin",
]);
export type PanelName = typeof PanelName.Type;
export const RegistrarName = Schema.Literals(["namecheap", "namesilo", "resellerclub"]);
export type RegistrarName = typeof RegistrarName.Type;
export const GatewayName = Schema.Literals([
  "authorizenet",
  "banktransfer",
  "gocardless",
  "mollie",
  "paypal",
  "stripe",
]);
export type GatewayName = typeof GatewayName.Type;
export const AuthorityName = Schema.Literals(["hmrc", "vies"]);
export type AuthorityName = typeof AuthorityName.Type;
export const AccessPointName = Schema.Literals(["einvoicebe"]);
export type AccessPointName = typeof AccessPointName.Type;

/** What some registrars can do and others cannot. */
export const Ability = Schema.Literals([
  /** Tells the code for a transfer to another registrar, or mails it to the registrant. */
  "authCode",
  /** Tells and changes the contacts that the registry has. */
  "contacts",
  /** Asks registrants to confirm their e-mail address, and tells whether they did. */
  "verification",
  /** Answers for the names below a domain. */
  "records",
  /** Forwards mail. */
  "forwards",
  /** Hides who the registrant is, or ends that, while the domain runs. */
  "idProtection",
  /** Registers name servers below a domain. */
  "hosts",
  /** Gives a domain of the United Kingdom to another registrar. */
  "release",
  /** Deletes a domain before it expires. */
  "removal",
  /** Gets a domain back that the registry is about to delete. */
  "restore",
  /** Tells what the operator pays. */
  "prices",
  /** Sells names for which the registry wants more, and tells how much. */
  "premium",
  /** Proposes names. */
  "suggestions",
  /** Registers names with letters other than those of ASCII. */
  "idn",
]);
export type Ability = typeof Ability.Type;

/**
 * What each registrar can do, as far as wsctl makes use of it. Its driver has to do just that, and pages show no more.
 */
export const abilities = {
  namecheap: ["contacts", "records", "forwards", "idProtection", "hosts", "restore", "prices", "premium", "idn"],
  namesilo: [
    "authCode",
    "contacts",
    "verification",
    "records",
    "forwards",
    "idProtection",
    "hosts",
    "restore",
    "prices",
  ],
  resellerclub: [
    "authCode",
    "contacts",
    "verification",
    "records",
    "idProtection",
    "hosts",
    "release",
    "removal",
    "restore",
    "prices",
    "premium",
    "suggestions",
    "idn",
  ],
} as const satisfies Record<RegistrarName, ReadonlyArray<Ability>>;

/** The kinds of records that each registrar keeps. It cannot hold others, and whoever edits a zone is not offered them. */
export const recordKinds = {
  namecheap: ["A", "AAAA", "CNAME", "MX", "TXT", "Redirect", "Frame"],
  namesilo: ["A", "AAAA", "CNAME", "MX", "TXT"],
  resellerclub: ["A", "AAAA", "CNAME", "MX", "TXT", "SRV"],
} as const satisfies Record<RegistrarName, ReadonlyArray<RecordKind>>;

/** Whether a domain can have an extra. Hiding the registrant is the one that staff can order by hand where there is no registrar. */
export const canHave = (registrar: RegistrarName | null, extra: DomainExtra): boolean =>
  registrar === null ? extra === "idProtection" : isAble(registrar, extra);

/** Whether a registrar can do something. Without a registrar staff do by hand what there is to do. */
export const isAble = (registrar: RegistrarName | null, ability: Ability): boolean =>
  registrar !== null && Array.contains<Ability>(abilities[registrar], ability);

export type PanelSettings<Name extends PanelName> = (typeof panels)[Name]["settings"]["Type"];

/** What options may give a panel is one of its settings, a limit or its add-on plans, and its actions are those of machines. */
const described: {
  readonly [Name in PanelName]: {
    readonly options: ReadonlyArray<keyof PanelSettings<Name> | Limit | typeof addonPrefix>;
    readonly actions: ReadonlyArray<MachineAction>;
    readonly signsIn?: boolean;
    readonly keyAlone?: boolean;
    readonly choosesPasswords?: boolean;
    readonly shortcuts?: ReadonlyArray<Shortcut>;
  };
} = panels;

/** Whether a panel does something with an option that it is given under this name. */
export const understands = (panel: PanelName, name: string): boolean =>
  Array.contains(described[panel].options, name) ||
  (String.startsWith(addonPrefix)(name) && Array.contains(described[panel].options, addonPrefix));

export const actionsOf = (panel: PanelName): ReadonlyArray<MachineAction> => described[panel].actions;

/** The parts of its panel that a customer can be signed in to directly. */
export const shortcutsOf = (panel: PanelName): ReadonlyArray<Shortcut> => described[panel].shortcuts ?? [];

/** Whether a secret key alone lets a program into a panel. Elsewhere it belongs to a user. */
export const hasSecretKeys = (panel: PanelName): boolean => described[panel].keyAlone === true;

/** Whether staff can be signed in to the panel itself as the user of wsctl there. */
export const signsIn = (panel: PanelName): boolean => described[panel].signsIn === true;

/** The names under which a panel takes options. Add-on plans take any name that begins with `addon`. */
export const optionNamesOf = (panel: PanelName) => described[panel].options;

export const isLimit = (name: string): name is Limit => Array.contains(Struct.keys(limits), name);
export type RegistrarSettings<Name extends RegistrarName> = (typeof registrars)[Name]["settings"]["Type"];
export type GatewaySettings<Name extends GatewayName> = (typeof gateways)[Name]["settings"]["Type"];
export type AuthoritySettings<Name extends AuthorityName> = (typeof authorities)[Name]["settings"]["Type"];
export type AccessPointSettings<Name extends AccessPointName> = (typeof accessPoints)[Name]["settings"]["Type"];

type Keys<Kind extends Record<string, { readonly settings: { readonly fields: object } }>> = {
  [Name in keyof Kind]: keyof Kind[Name]["settings"]["fields"];
}[keyof Kind];

/** Every setting of every module, each of which has a label in every language. */
export type SettingName =
  | Keys<typeof panels>
  | Keys<typeof registrars>
  | Keys<typeof gateways>
  | Keys<typeof authorities>
  | Keys<typeof accessPoints>;

/** The settings that need more words than a label, such as where to find a key at its provider. */
export type ExplainedSetting =
  | "authorizenet.apiLoginId"
  | "authorizenet.currency"
  | "authorizenet.keepMethods"
  | "authorizenet.sandbox"
  | "banktransfer.instructions"
  | "cpanel.dedicatedIp"
  | "cpanel.keepDns"
  | "cpanel.oversell"
  | "cpanel.package"
  | "cpanel.reseller"
  | "directadmin.ip"
  | "directadmin.reseller"
  | "einvoicebe.apiKey"
  | "enhance.plan"
  | "gocardless.accessToken"
  | "gocardless.sandbox"
  | "gocardless.webhookSecret"
  | "hestiacp.ip"
  | "hestiacp.package"
  | "hetzner.image"
  | "hetzner.location"
  | "hetzner.serverType"
  | "hmrc.clientId"
  | "mollie.apiKey"
  | "mollie.keepMethods"
  | "hmrc.sandbox"
  | "interworx.ip"
  | "interworx.package"
  | "namecheap.account"
  | "namecheap.apiKey"
  | "namecheap.clientIp"
  | "namecheap.sandbox"
  | "namesilo.apiKey"
  | "namesilo.sandbox"
  | "paypal.clientId"
  | "paypal.keepMethods"
  | "paypal.webhookId"
  | "plesk.ip"
  | "plesk.reseller"
  | "proxmox.clone"
  | "proxmox.cloudInit"
  | "proxmox.template"
  | "pterodactyl.cpuPercent"
  | "pterodactyl.diskMegabytes"
  | "pterodactyl.environment"
  | "pterodactyl.io"
  | "pterodactyl.locationId"
  | "pterodactyl.swapMegabytes"
  | "resellerclub.apiKey"
  | "resellerclub.customerId"
  | "resellerclub.resellerId"
  | "resellerclub.sandbox"
  | "solusvm1.node"
  | "solusvm1.nodeGroup"
  | "solusvm1.osTemplate"
  | "solusvm1.planName"
  | "solusvm2.osId"
  | "solusvm2.projectId"
  | "stripe.keepMethods"
  | "stripe.publishableKey"
  | "stripe.secretKey"
  | "stripe.webhookSecret"
  | "virtualizor.cores"
  | "virtualizor.memoryMegabytes"
  | "virtualizor.osId"
  | "virtualizor.planId"
  | "virtualizor.serverId"
  | "virtualmin.plan";

const planOf = <Name extends PanelName>(name: Name) =>
  Schema.Struct({ name: Schema.Literal(name), settings: panels[name].settings });

/** The panel that sets up a product, with what it is told about its accounts. */
export const PanelPlan = Schema.Union([
  planOf("cpanel"),
  planOf("directadmin"),
  planOf("enhance"),
  planOf("hestiacp"),
  planOf("hetzner"),
  planOf("interworx"),
  planOf("plesk"),
  planOf("proxmox"),
  planOf("pterodactyl"),
  planOf("solusvm1"),
  planOf("solusvm2"),
  planOf("virtualizor"),
  planOf("virtualmin"),
]);
export type PanelPlan = typeof PanelPlan.Type;

/** An account of the operator, with all that its module needs, as a form sends it, and as it is shown. */
const accountOf = <
  Name extends string,
  Settings extends Schema.Constraint,
  Given extends Schema.Constraint,
  Shown extends Schema.Constraint,
>(
  name: Name,
  module: { readonly settings: Settings; readonly given: Given; readonly shown: Shown },
) => ({
  whole: Schema.Struct({ name: Schema.Literal(name), settings: module.settings }),
  given: Schema.Struct({ name: Schema.Literal(name), enabled: Schema.Boolean, settings: module.given }),
  shown: Schema.Struct({
    name: Schema.Literal(name),
    enabled: Schema.Boolean,
    /** Nothing if it was never set up. */
    settings: Schema.NullOr(module.shown),
    /** Which of its secrets are stored. */
    secrets: Schema.Array(Schema.String),
  }),
});

const namecheap = accountOf("namecheap", registrars.namecheap);
const namesilo = accountOf("namesilo", registrars.namesilo);
const resellerclub = accountOf("resellerclub", registrars.resellerclub);
export const RegistrarInput = Schema.Union([namecheap.given, namesilo.given, resellerclub.given]);
export type RegistrarInput = typeof RegistrarInput.Type;
/** A registrar with everything that it has to be told. */
export const RegistrarAccount = Schema.Union([namecheap.whole, namesilo.whole, resellerclub.whole]);
export const RegistrarView = Schema.Union([namecheap.shown, namesilo.shown, resellerclub.shown]);
export type RegistrarView = typeof RegistrarView.Type;

const authorizenet = accountOf("authorizenet", gateways.authorizenet);
const banktransfer = accountOf("banktransfer", gateways.banktransfer);
const gocardless = accountOf("gocardless", gateways.gocardless);
const mollie = accountOf("mollie", gateways.mollie);
const paypal = accountOf("paypal", gateways.paypal);
const stripe = accountOf("stripe", gateways.stripe);
export const GatewayInput = Schema.Union([
  authorizenet.given,
  banktransfer.given,
  gocardless.given,
  mollie.given,
  paypal.given,
  stripe.given,
]);
export type GatewayInput = typeof GatewayInput.Type;
/** A processor with everything that it has to be told. */
export const GatewayAccount = Schema.Union([
  authorizenet.whole,
  banktransfer.whole,
  gocardless.whole,
  mollie.whole,
  paypal.whole,
  stripe.whole,
]);
export const GatewayView = Schema.Union([
  authorizenet.shown,
  banktransfer.shown,
  gocardless.shown,
  mollie.shown,
  paypal.shown,
  stripe.shown,
]);
export type GatewayView = typeof GatewayView.Type;

const hmrc = accountOf("hmrc", authorities.hmrc);
const vies = accountOf("vies", authorities.vies);
export const AuthorityInput = Schema.Union([hmrc.given, vies.given]);
export type AuthorityInput = typeof AuthorityInput.Type;
/** An authority with everything that it has to be told. */
export const AuthorityAccount = Schema.Union([hmrc.whole, vies.whole]);
export const AuthorityView = Schema.Union([hmrc.shown, vies.shown]);
export type AuthorityView = typeof AuthorityView.Type;

const einvoicebe = accountOf("einvoicebe", accessPoints.einvoicebe);
export const AccessPointInput = Schema.Union([einvoicebe.given]);
export type AccessPointInput = typeof AccessPointInput.Type;
/** An access point with everything that it has to be told. */
export const AccessPointAccount = Schema.Union([einvoicebe.whole]);
export const AccessPointView = Schema.Union([einvoicebe.shown]);
export type AccessPointView = typeof AccessPointView.Type;

/** How a setting is entered. */
export type Input =
  | { readonly _tag: "Choice"; readonly choices: ReadonlyArray<string> }
  | { readonly _tag: "Flag" | "Number" | "Secret" | "Text" | "Translated" };

const inputOf = (ast: SchemaAST.AST): Input => {
  if (SchemaAST.isBoolean(ast)) return { _tag: "Flag" };
  if (SchemaAST.isNumber(ast)) return { _tag: "Number" };
  if (SchemaAST.isDeclaration(ast)) return { _tag: "Secret" };
  if (SchemaAST.isObjects(ast)) return { _tag: "Translated" };
  if (!SchemaAST.isUnion(ast)) return { _tag: "Text" };
  const choices = Array.filter(ast.types, SchemaAST.isLiteral);
  if (choices.length > 0) return { _tag: "Choice", choices: Array.map(choices, ({ literal }) => `${literal}`) };
  return pipe(
    Array.findFirst(ast.types, (member) => !SchemaAST.isNull(member)),
    Option.match({ onNone: (): Input => ({ _tag: "Text" }), onSome: inputOf }),
  );
};

/** The settings of a module in the order of its form, such as `fieldsOf(gateways.stripe.settings)`. */
export const fieldsOf = <F extends Schema.Struct.Fields>({ fields }: Schema.Struct<F>) =>
  Array.map(Struct.keys(fields), (name) => ({ name, input: inputOf(Struct.get(fields, name).ast) }));
