/**
 * The outside systems wsctl speaks to, and what each of them has to be told.
 * Forms are drawn from these schemas, and what is stored is checked by them.
 */
import { Array, Option, pipe, Schema, SchemaAST, SchemaIssue, Struct } from "effect";

import { secretly } from "./Problem.ts";
import { Line, OptionalLine } from "./Text.ts";
import { TranslatedBody } from "./Translated.ts";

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

/** Ways to pay. A bank transfer has no name of its own, but one in each language. */
export const gateways = {
  banktransfer: connection("", { instructions: TranslatedBody }, {}),
  paypal: connection("PayPal", { clientId: Line, webhookId: Line, sandbox: Schema.Boolean }, { secret: Secret }),
  stripe: connection(
    "Stripe",
    {
      keepMethods: Schema.Boolean,
      /** With it, customers pay in a form of Stripe on the page. Without it, on a page of Stripe. */
      publishableKey: OptionalLine.check(Schema.isPattern(/^(pk_\w+)?$/)),
    },
    { secretKey: Secret, webhookSecret: Secret },
  ),
} as const;

/** Tax authorities that say whether a number is valid. Anyone may ask the one of the European Union. */
export const authorities = {
  hmrc: connection("HMRC", { clientId: Line, sandbox: Schema.Boolean }, { clientSecret: Secret }),
  vies: connection("VIES", {}, {}),
} as const;

/** What processors notify wsctl of, by the names of these events there. The operator switches them on. */
export const notifications = {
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
export const GatewayName = Schema.Literals(["banktransfer", "paypal", "stripe"]);
export type GatewayName = typeof GatewayName.Type;
export const AuthorityName = Schema.Literals(["hmrc", "vies"]);
export type AuthorityName = typeof AuthorityName.Type;

export type PanelSettings<Name extends PanelName> = (typeof panels)[Name]["settings"]["Type"];
export type RegistrarSettings<Name extends RegistrarName> = (typeof registrars)[Name]["settings"]["Type"];
export type GatewaySettings<Name extends GatewayName> = (typeof gateways)[Name]["settings"]["Type"];
export type AuthoritySettings<Name extends AuthorityName> = (typeof authorities)[Name]["settings"]["Type"];

type Keys<Kind extends Record<string, { readonly settings: { readonly fields: object } }>> = {
  [Name in keyof Kind]: keyof Kind[Name]["settings"]["fields"];
}[keyof Kind];

/** Every setting of every module, each of which has a label in every language. */
export type SettingName =
  | Keys<typeof panels>
  | Keys<typeof registrars>
  | Keys<typeof gateways>
  | Keys<typeof authorities>;

/** The settings that need more words than a label, such as where to find a key at its provider. */
export type ExplainedSetting =
  | "banktransfer.instructions"
  | "cpanel.dedicatedIp"
  | "cpanel.package"
  | "cpanel.reseller"
  | "directadmin.ip"
  | "hmrc.clientId"
  | "hmrc.sandbox"
  | "namecheap.account"
  | "namecheap.apiKey"
  | "namecheap.clientIp"
  | "namecheap.sandbox"
  | "namesilo.apiKey"
  | "namesilo.sandbox"
  | "paypal.clientId"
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

const banktransfer = accountOf("banktransfer", gateways.banktransfer);
const paypal = accountOf("paypal", gateways.paypal);
const stripe = accountOf("stripe", gateways.stripe);
export const GatewayInput = Schema.Union([banktransfer.given, paypal.given, stripe.given]);
export type GatewayInput = typeof GatewayInput.Type;
/** A processor with everything that it has to be told. */
export const GatewayAccount = Schema.Union([banktransfer.whole, paypal.whole, stripe.whole]);
export const GatewayView = Schema.Union([banktransfer.shown, paypal.shown, stripe.shown]);
export type GatewayView = typeof GatewayView.Type;

const hmrc = accountOf("hmrc", authorities.hmrc);
const vies = accountOf("vies", authorities.vies);
export const AuthorityInput = Schema.Union([hmrc.given, vies.given]);
export type AuthorityInput = typeof AuthorityInput.Type;
/** An authority with everything that it has to be told. */
export const AuthorityAccount = Schema.Union([hmrc.whole, vies.whole]);
export const AuthorityView = Schema.Union([hmrc.shown, vies.shown]);
export type AuthorityView = typeof AuthorityView.Type;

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
