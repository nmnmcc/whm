/**
 * The outside systems wsctl speaks to, and what each of them has to be told.
 * Forms are drawn from these schemas, and what is stored is checked by them.
 * Payment providers and tax authorities come from plugins, which name them;
 * panels and registrars are listed here.
 */
import { Array, Option, pipe, Schema, SchemaAST, SchemaIssue, Struct } from "effect";

import { secretly } from "./Problem.ts";
import { CurrencyCode, Line, OptionalLine } from "./Text.ts";
import { inEach, TranslatedNotes } from "./Translated.ts";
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

/** Where a processor sends them. */
export const notificationsPath = (gateway: string): `/${string}` => `/api/gateways/${gateway}/notifications`;

export const PanelName = Schema.Literals(["cpanel", "directadmin", "plesk", "proxmox"]);
export type PanelName = typeof PanelName.Type;
export const RegistrarName = Schema.Literals(["namecheap", "namesilo", "resellerclub"]);
export type RegistrarName = typeof RegistrarName.Type;

/**
 * The name of a plugin, or of a module that one brings, such as a payment
 * provider. It becomes a part of addresses and of keys of settings.
 */
export const ModuleName = Schema.String.check(
  Schema.isPattern(/^[a-z][a-z0-9-]{1,30}$/, {
    expected: "the name of a plugin or of one of its modules",
    problem: { _tag: "Unknown" },
  }),
);
export type ModuleName = typeof ModuleName.Type;

/** A payment provider, by the name that its plugin gives it. */
export const GatewayName = ModuleName;
export type GatewayName = ModuleName;

/** A tax authority, by the name that its plugin gives it. */
export const AuthorityName = ModuleName;
export type AuthorityName = ModuleName;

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

type Keys<Kind extends Record<string, { readonly settings: { readonly fields: object } }>> = {
  [Name in keyof Kind]: keyof Kind[Name]["settings"]["fields"];
}[keyof Kind];

/** Every setting of every panel and registrar, each of which has a label in every language. */
export type SettingName = Keys<typeof panels> | Keys<typeof registrars>;

/** The settings that need more words than a label, such as where to find a key at its provider. */
export type ExplainedSetting =
  | "cpanel.dedicatedIp"
  | "cpanel.package"
  | "cpanel.reseller"
  | "directadmin.ip"
  | "namecheap.account"
  | "namecheap.apiKey"
  | "namecheap.clientIp"
  | "namecheap.sandbox"
  | "namesilo.apiKey"
  | "namesilo.sandbox"
  | "plesk.ip"
  | "proxmox.clone"
  | "proxmox.cloudInit"
  | "proxmox.template"
  | "resellerclub.apiKey"
  | "resellerclub.customerId"
  | "resellerclub.resellerId"
  | "resellerclub.sandbox";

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

/** How a setting is entered. Text and secrets of several lines, such as keys in PEM, are entered into a box. */
export const Input = Schema.Union([
  Schema.TaggedStruct("Choice", { choices: Schema.Array(Schema.String) }),
  Schema.TaggedStruct("Flag", {}),
  Schema.TaggedStruct("Number", {}),
  Schema.TaggedStruct("Translated", {}),
  Schema.TaggedStruct("Text", { lines: Schema.Boolean }),
  Schema.TaggedStruct("Secret", { lines: Schema.Boolean }),
]);
export type Input = typeof Input.Type;

/** Marks a setting of several lines, which a form shows as a box. */
export const severalLines = { "wsctl/lines": true } as const;

/**
 * Whether a schema carries a mark, on itself or on one of its checks: a
 * setting that a plugin narrows with a check of its own keeps its shape.
 */
export const isMarked = (ast: SchemaAST.AST, mark: string): boolean =>
  ast.annotations?.[mark] === true || Array.some(ast.checks ?? [], ({ annotations }) => annotations?.[mark] === true);

const linesOf = (ast: SchemaAST.AST): boolean => isMarked(ast, "wsctl/lines");

const inputOf = (ast: SchemaAST.AST): Input => {
  if (SchemaAST.isBoolean(ast)) return { _tag: "Flag" };
  if (SchemaAST.isNumber(ast)) return { _tag: "Number" };
  if (SchemaAST.isDeclaration(ast)) return { _tag: "Secret", lines: linesOf(ast) };
  if (SchemaAST.isObjects(ast)) return { _tag: "Translated" };
  if (!SchemaAST.isUnion(ast)) return { _tag: "Text", lines: linesOf(ast) };
  const choices = Array.filter(ast.types, SchemaAST.isLiteral);
  if (choices.length > 0) return { _tag: "Choice", choices: Array.map(choices, ({ literal }) => `${literal}`) };
  return pipe(
    Array.findFirst(ast.types, (member) => !SchemaAST.isNull(member)),
    Option.match({ onNone: (): Input => ({ _tag: "Text", lines: false }), onSome: inputOf }),
  );
};

/** The settings of a module in the order of its form, such as `fieldsOf(panels.plesk.settings)`. */
export const fieldsOf = <F extends Schema.Struct.Fields>({ fields }: { readonly fields: F }) =>
  Array.map(Struct.keys(fields), (name) => ({ name, input: inputOf(Struct.get(fields, name).ast) }));

/** What a setting can be in a form, whichever module it belongs to. The schema of the module says what is right. */
const SettingValue = Schema.Union([
  Schema.String,
  Schema.Finite,
  Schema.Boolean,
  Schema.Null,
  Schema.Redacted(Schema.String),
  Schema.toEncoded(TranslatedNotes),
]);

/** The settings of any module, as a form holds and sends them. */
export const ModuleSettings = Schema.Record(Schema.String, SettingValue);
export type ModuleSettings = typeof ModuleSettings.Type;

/**
 * The settings of a module of a plugin: a struct of the shapes of its API,
 * which needs no services to be read.
 */
export type SettingsSchema = Schema.Top & {
  readonly fields: Schema.Struct.Fields;
  readonly DecodingServices: never;
  readonly EncodingServices: never;
};

/** Words of a plugin, which it has in every language. */
export const Words = inEach(Schema.String);
export type Words = typeof Words.Type;

/**
 * How a customer pays through a provider, as invoices name it to whoever reads
 * them: by transfer to the account of the operator, through a service on the
 * internet, with a card, or by a debit from their account.
 */
export const Means = Schema.Literals(["transfer", "online", "card", "debit"]);
export type Means = typeof Means.Type;

/** What a plugin brings. */
export const ModuleKind = Schema.Literals(["gateway", "authority"]);
export type ModuleKind = typeof ModuleKind.Type;

/** A module of a plugin as pages name it: what it is, and what it is called in every language. */
export const Named = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("gateway"), label: Words, means: Means }),
  Schema.Struct({ kind: Schema.Literal("authority"), label: Words }),
]);
export type Named = typeof Named.Type;

/** The modules of plugins by their names. */
export const NamedModules = Schema.Record(Schema.String, Named);
export type NamedModules = typeof NamedModules.Type;

export const Field = Schema.Struct({
  name: Schema.String,
  input: Input,
  label: Words,
  /** What helps to fill it in, such as where the provider shows a key. */
  hint: Schema.NullOr(Words),
  /** The names of the choices that have any, by their values. */
  choices: Schema.Record(Schema.String, Words),
});
export type Field = typeof Field.Type;

/** What every module of a plugin is, with the settings of the account of the operator there. */
const moduleView = {
  name: ModuleName,
  /** The plugin that brings it. */
  plugin: ModuleName,
  label: Words,
  /** One line for whoever does not know it. */
  about: Words,
  fields: Schema.Array(Field),
  enabled: Schema.Boolean,
  /** Nothing if it was never set up. */
  settings: Schema.NullOr(ModuleSettings),
  /** Which of its secrets are stored. */
  secrets: Schema.Array(Schema.String),
};

/** What a provider sends notifications about, which the operator switches on there, and above which setting that is said. */
export const Told = Schema.Struct({ events: Schema.Array(Schema.String), before: Schema.String });
export type Told = typeof Told.Type;

export const GatewayView = Schema.Struct({
  ...moduleView,
  notifications: Schema.NullOr(Told),
  /** What the account takes, where it does not take any currency. Only one that opens says. */
  currencies: Schema.NullOr(Schema.Array(CurrencyCode)),
});
export type GatewayView = typeof GatewayView.Type;

export const AuthorityView = Schema.Struct(moduleView);
export type AuthorityView = typeof AuthorityView.Type;

/** The settings of a module as a form sends them. Its plugin checks them, and secrets that are left out stay. */
export const ModuleInput = Schema.Struct({ name: ModuleName, enabled: Schema.Boolean, settings: ModuleSettings });
export type ModuleInput = typeof ModuleInput.Type;
