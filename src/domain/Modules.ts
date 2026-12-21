/**
 * The outside systems wsctl speaks to, and what each of them has to be told.
 * Forms are drawn from these schemas, and what is stored is checked by them.
 */
import { Array, Option, pipe, Schema, SchemaAST, SchemaIssue, Struct } from "effect";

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

/** What is asked of Proxmox for one type of guest alone. */
export const onlyFor = {
  template: "lxc",
  clone: "qemu",
  diskGigabytes: "lxc",
  bridge: "lxc",
  cloudInit: "qemu",
} as const;

const absent = (setting: keyof typeof onlyFor) => ({
  path: [setting],
  issue: new SchemaIssue.MissingKey(undefined),
});

/** Panels and hypervisors, with what a product tells them about its accounts. */
export const panels = {
  cpanel: {
    label: "cPanel & WHM",
    settings: Schema.Struct({ package: Line, dedicatedIp: Schema.Boolean, reseller: Schema.Boolean }),
  },
  directadmin: { label: "DirectAdmin", settings: Schema.Struct({ package: Line, ip: OptionalLine }) },
  plesk: { label: "Plesk", settings: Schema.Struct({ plan: Line, ip: OptionalLine }) },
  proxmox: {
    label: "Proxmox VE",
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
      // What a guest is made from may be left to an option of the customer.
      Schema.makeFilter(
        ({ bridge, diskGigabytes, guest }) =>
          guest === "lxc"
            ? [
                ...(diskGigabytes === null ? [absent("diskGigabytes")] : []),
                ...(bridge === "" ? [absent("bridge")] : []),
              ]
            : [],
        { expected: "a disk and a bridge for a container", problem: { _tag: "Missing" } },
      ),
    ),
  },
} as const;

/** Whether a secret key alone lets a program into a panel. Elsewhere it belongs to a user. */
export const hasSecretKeys = (panel: PanelName): boolean => panel === "plesk";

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

export const PanelName = Schema.Literals(["cpanel", "directadmin", "plesk", "proxmox"]);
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
  | "cpanel.package"
  | "cpanel.reseller"
  | "directadmin.ip"
  | "einvoicebe.apiKey"
  | "gocardless.accessToken"
  | "gocardless.sandbox"
  | "gocardless.webhookSecret"
  | "hmrc.clientId"
  | "mollie.apiKey"
  | "mollie.keepMethods"
  | "hmrc.sandbox"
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
  | "proxmox.clone"
  | "proxmox.cloudInit"
  | "proxmox.template"
  | "resellerclub.apiKey"
  | "resellerclub.customerId"
  | "resellerclub.resellerId"
  | "resellerclub.sandbox"
  | "stripe.keepMethods"
  | "stripe.publishableKey"
  | "stripe.secretKey"
  | "stripe.webhookSecret";

const planOf = <Name extends PanelName>(name: Name) =>
  Schema.Struct({ name: Schema.Literal(name), settings: panels[name].settings });

/** The panel that sets up a product, with what it is told about its accounts. */
export const PanelPlan = Schema.Union([planOf("cpanel"), planOf("directadmin"), planOf("plesk"), planOf("proxmox")]);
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
