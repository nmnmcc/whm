/**
 * Namecheap. All commands go to one address, as forms, which keeps the key out
 * of it, and are answered in XML. Namecheap listens only to the addresses that
 * the operator has entered there.
 */
import { Domain, Failure, Http, Registrar, Setting } from "@nmnmcc/wsctl/plugin";
import {
  Array,
  BigDecimal,
  Effect,
  HashMap,
  HashSet,
  Option,
  Order,
  pipe,
  Predicate,
  Record,
  Schema,
  SchemaTransformation,
  Stream,
  String,
  Struct,
} from "effect";
import { Xml } from "effect/encoding";
import { HttpClientRequest, type UrlParams } from "effect/http";

import { attributes } from "./attributes.ts";

const Settings = Schema.Struct({
  apiUser: Setting.Line,
  /** The account that the commands act on, if it is not that of the API user. */
  account: Setting.OptionalLine,
  /** The address of this installation that the registrar lets in. */
  clientIp: Setting.Line,
  sandbox: Setting.Flag,
  apiKey: Setting.Secret,
});

/** How many names may be checked at once. */
const mostNames = 50;
/** How many domains are told at once. */
const mostDomains = 100;
/** For how many seconds others may remember a record at most. */
const longestTtl = 60_000;

/** Namecheap charges in no other currency, and names none for the prices of single names. */
const usDollar = Domain.CurrencyCode.make("USD");

/** The numbers of errors within Namecheap, which may pass. */
const passing = HashSet.make("3050900", "5019169", "5050169", "5050900");

/** An element of an answer, with its attributes as fields. */
interface Found {
  readonly [attribute: string]: unknown;
  readonly tag: string;
  readonly text: string;
  readonly within: ReadonlyArray<Found>;
  /** The texts of the elements in it, by their names. */
  readonly texts: Readonly<Record<string, string>>;
}

const textOf = ({ children }: Xml.Element): string => Array.join(Array.filter(children, Predicate.isString), "");

/** The attributes are in lower case, because Namecheap does not always use the same capitals. */
const contentOf = (element: Xml.Element): Found => {
  const inner = Array.filter(element.children, (child): child is Xml.Element => !Predicate.isString(child));
  return {
    ...Record.mapKeys(element.attributes, String.toLowerCase),
    tag: element.name,
    text: textOf(element),
    within: Array.map(inner, contentOf),
    texts: Record.fromEntries(Array.map(inner, (child) => [child.name, String.trim(textOf(child))])),
  };
};

/** The elements that a path in an answer leads to. */
const elements =
  <S extends Schema.Constraint>(path: ReadonlyArray<string>, schema: S) =>
  ({ status, text }: Http.Answer) =>
    Stream.make(text).pipe(
      Stream.pipeThroughChannel(Xml.decodeString()),
      Stream.pipeThroughChannel(Xml.elements(["ApiResponse", ...path])),
      Stream.map(contentOf),
      Stream.runCollect,
      Effect.flatMap(Schema.decodeUnknownEffect(schema)),
      Effect.mapError(
        () =>
          new Failure.ModuleError({ reason: "Unreachable", detail: `The answer makes no sense (status ${status}).` }),
      ),
    );

const Any = Schema.Array(Schema.Unknown);

/** Those of several elements that make sense. */
const sound =
  <S extends Schema.ConstraintDecoder<unknown>>(schema: S) =>
  (found: ReadonlyArray<unknown>): ReadonlyArray<S["Type"]> =>
    Array.getSomes(Array.map(found, (one) => Schema.decodeUnknownOption(schema)(one)));

const Flag = Schema.Literals(["true", "True", "false", "False"]).pipe(
  Schema.decodeTo(
    Schema.Boolean,
    SchemaTransformation.transform({
      decode: (text) => text === "true" || text === "True",
      encode: (flag) => (flag ? "true" : "false"),
    }),
  ),
);

/** A day written `MM/DD/YYYY`. */
const Day = Schema.Trim.pipe(
  Schema.decodeTo(
    Domain.CalendarDate,
    SchemaTransformation.transform({
      decode: String.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$1-$2"),
      encode: String.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$2/$3/$1"),
    }),
  ),
);

/** The registries of some extensions take days, about which the last one tells. */
const Creation = Schema.Tuple([Schema.Struct({ registered: Flag, nonrealtimedomain: Schema.optionalKey(Flag) })]);
const Outcome = Schema.Tuple([Schema.Struct({ status: Schema.Literals(["OK", "ERROR"]) })]);
const Errors = Schema.NonEmptyArray(Schema.Struct({ number: Schema.String, text: Schema.Trim }));
const maybeMissing = Schema.optionalKey(Schema.String);
const Check = Schema.Struct({
  domain: Domain.HostName,
  available: Flag,
  ispremiumname: Flag,
  premiumregistrationprice: maybeMissing,
  premiumrenewalprice: maybeMissing,
  eapfee: maybeMissing,
});
const Transfer = Schema.Tuple([
  Schema.Struct({ transfer: Schema.optionalKey(Flag), statusdescription: Schema.optionalKey(Schema.String) }),
]);
const Owned = Schema.Struct({ name: Domain.HostName, expires: Schema.optionalKey(Day) });
const Total = Schema.Struct({ text: Schema.FiniteFromString });
const ListedTransfer = Schema.Struct({
  domainname: Domain.HostName,
  status: Schema.String,
  statusdescription: Schema.String,
});
/** A domain that is shared with the account may come without a status. */
const Details = Schema.Tuple([Schema.Struct({ status: Schema.optionalKey(Schema.String) })]);
const Expiry = Schema.Tuple([Schema.Struct({ text: Day })]);
const Nameserver = Schema.Struct({ text: Domain.HostName });
const Lock = Schema.Tuple([Schema.Struct({ registrarlockstatus: Flag })]);
const Delegation = Schema.Tuple([Schema.Struct({ isusingourdns: Flag })]);

/** A record as Namecheap has it. All of them have a priority, which means something for mail only. */
const Row = Schema.Struct({
  name: Schema.String,
  type: Schema.String,
  address: Schema.String,
  mxpref: maybeMissing,
  ttl: maybeMissing,
});
type Row = typeof Row.Type;
/**
 * All records of a domain, and where its mail goes. The records are replaced
 * together, so none of them may get lost in reading.
 */
const Hosts = Schema.Tuple([
  Schema.Struct({ isusingourdns: Flag, emailtype: maybeMissing, within: Schema.Array(Row) }),
]);

const Privacy = Schema.Tuple([
  Schema.Struct({ enabled: Schema.String, texts: Schema.Struct({ ID: Schema.optionalKey(Schema.String) }) }),
]);
const FreePrivacy = Schema.Struct({ id: Schema.String, expires: maybeMissing });
const ContactParts = Schema.Array(
  Schema.Struct({ tag: Schema.String, texts: Schema.Record(Schema.String, Schema.String) }),
);
const HostAddress = Schema.Tuple([Schema.Struct({ ip: maybeMissing })]);

const PriceCategory = Schema.Struct({ name: Schema.String, within: Any });
const PricedExtension = Schema.Struct({ name: Registrar.Extension, within: Any });
const PriceOfYear = Schema.Struct({
  duration: Schema.Literal("1"),
  durationtype: Schema.Literal("YEAR"),
  price: Schema.NonEmptyString.pipe(Schema.decodeTo(Schema.BigDecimalFromString)),
  /** What comes on top, such as the fee of ICANN. */
  additionalcost: Schema.optionalKey(Schema.BigDecimalFromString),
  currency: Domain.CurrencyCode,
});

const noReason = "Namecheap did not do it and gives no reason.";

type Parameters = Readonly<Record<string, UrlParams.Coercible>>;

const yesOrNo = (answer: boolean): string => (answer ? "yes" : "no");

/** Several things as `HostName1`, `Address1`, `HostName2` and so on. */
const numbered = (all: ReadonlyArray<Parameters>): Parameters =>
  Record.fromEntries(
    Array.flatMap(all, (fields, index) =>
      Array.map(Record.toEntries(fields), ([field, value]) => [`${field}${index + 1}`, value] as const),
    ),
  );

/** What Namecheap calls the roles of contacts. */
const roleNames = {
  registrant: "Registrant",
  tech: "Tech",
  admin: "Admin",
  billing: "AuxBilling",
} as const satisfies Record<Registrar.Role, string>;

const fieldsOf = (registrant: Registrar.Registrant): Readonly<Record<string, string>> => {
  const contact = Registrar.contactOf(registrant);
  return Record.filter(
    {
      FirstName: contact.givenName,
      LastName: contact.familyName,
      OrganizationName: contact.organization,
      Address1: contact.street,
      Address2: contact.streetMore,
      City: contact.city,
      StateProvince: contact.state,
      PostalCode: contact.postcode,
      Country: contact.country,
      Phone: contact.phone,
      EmailAddress: contact.email,
    },
    String.isNonEmpty,
  );
};

const contactsIn = (contacts: Registrar.Contacts): Parameters => {
  const inRole = (role: Registrar.Role) =>
    Record.mapKeys(fieldsOf(contacts[role]), (field) => `${roleNames[role]}${field}`);
  return { ...inRole("registrant"), ...inRole("tech"), ...inRole("admin"), ...inRole("billing") };
};

/** What is told of the contacts of a domain: the fields of each by what Namecheap calls its role. */
type Told = Readonly<Record<string, Readonly<Record<string, string>>>>;

const recordedIn = (
  told: Told,
  role: Registrar.Role,
): Effect.Effect<Registrar.RecordedContacts["registrant"], Failure.ModuleError> =>
  Option.match(Record.get(told, roleNames[role]), {
    onNone: () => Failure.unreachable(`Namecheap does not tell the contact ${roleNames[role]}.`),
    onSome: (fields) => {
      const of = (field: string) => fields[field] ?? "";
      return Effect.succeed(
        Registrar.recordedOf({
          givenName: of("FirstName"),
          familyName: of("LastName"),
          organization: of("OrganizationName"),
          email: of("EmailAddress"),
          phone: of("Phone"),
          street: of("Address1"),
          streetMore: of("Address2"),
          city: of("City"),
          state: of("StateProvince"),
          postcode: of("PostalCode"),
          country: of("Country"),
        }),
      );
    },
  });

/** An amount in US dollars. Zero stands for a price that there is not. */
const costOf = (text = ""): Registrar.Cost | null =>
  pipe(
    BigDecimal.fromString(text),
    Option.filter(BigDecimal.isPositive),
    Option.match({ onNone: () => null, onSome: (amount) => ({ amount, currency: usDollar }) }),
  );

/** Says which price is accepted. Namecheap refuses an order if it wants another. */
const priceOf = (premium: Registrar.Cost | null) =>
  Predicate.isNull(premium)
    ? Effect.succeed({})
    : premium.currency === usDollar
      ? Effect.succeed({ IsPremiumDomain: "true", PremiumPrice: BigDecimal.format(premium.amount) })
      : Failure.refused(`Namecheap sells premium names for US dollars, not for ${premium.currency}.`);

/**
 * What Namecheap calls the languages of names, which is the three letters of
 * ISO 639-2 in their bibliographic form, and for some an older code.
 */
const languageCodes: Readonly<Record<Registrar.NameLanguage, string>> = {
  ae: "ave",
  af: "afr",
  an: "arg",
  ar: "ara",
  as: "asm",
  az: "aze",
  ba: "bak",
  be: "bel",
  bg: "bul",
  bn: "ben",
  bo: "tib",
  bs: "bos",
  ca: "cat",
  ce: "che",
  co: "cos",
  cs: "cze",
  cv: "chv",
  cy: "wel",
  da: "dan",
  de: "ger",
  dv: "div",
  el: "gre",
  en: "eng",
  es: "spa",
  et: "est",
  eu: "baq",
  fa: "per",
  fi: "fin",
  fj: "fij",
  fo: "fao",
  fr: "fre",
  fy: "fry",
  ga: "gle",
  gd: "gla",
  gu: "guj",
  he: "heb",
  hi: "hin",
  hr: "scr",
  hu: "hun",
  hy: "arm",
  id: "ind",
  is: "isl",
  it: "ita",
  ja: "jpn",
  jv: "jav",
  ka: "geo",
  kk: "kaz",
  km: "khm",
  ko: "kor",
  ks: "kas",
  ku: "kur",
  ky: "kir",
  lb: "ltz",
  lo: "lao",
  lt: "lit",
  lv: "lav",
  mi: "mri",
  mk: "mkd",
  ml: "mal",
  mn: "mon",
  ms: "msa",
  mt: "mlt",
  my: "bur",
  ne: "nep",
  nl: "dut",
  no: "nor",
  or: "ori",
  os: "oss",
  pa: "pan",
  pl: "pol",
  ps: "pus",
  pt: "por",
  ro: "rum",
  ru: "rus",
  sa: "san",
  sc: "srd",
  sd: "snd",
  si: "sin",
  sk: "slo",
  sl: "slv",
  sm: "smo",
  so: "som",
  sq: "alb",
  sr: "srp",
  sv: "swe",
  sw: "swa",
  ta: "tam",
  te: "tel",
  tg: "tgk",
  th: "tha",
  tr: "tur",
  uk: "ukr",
  ur: "urd",
  uz: "uzb",
  vi: "vie",
  yi: "yid",
  zh: "chi",
  // These have no code of two letters.
  ast: "ast",
  awa: "awa",
  bal: "bal",
  ban: "ban",
  bas: "bas",
  bho: "bho",
  car: "car",
  cop: "cop",
  doi: "doi",
  gon: "gon",
  inh: "inh",
  raj: "raj",
  syr: "syr",
};

const kinds: Readonly<Record<string, Registrar.RecordKind>> = {
  A: "A",
  AAAA: "AAAA",
  CNAME: "CNAME",
  MX: "MX",
  TXT: "TXT",
  URL: "Redirect",
  URL301: "Redirect",
  FRAME: "Frame",
};

/** What wsctl makes of a record, if it knows its kind. */
const recordOf = ({ address, mxpref, name, ttl = "1800", type }: Row): Option.Option<Registrar.ZoneRecord> =>
  Schema.decodeUnknownOption(Registrar.ZoneRecord)({
    _tag: kinds[type],
    host: name,
    ttl: Number(ttl),
    address,
    target: String.replace(/\.$/, "")(address),
    text: address,
    url: address,
    isPermanent: type === "URL301",
    priority: Number(mxpref),
  });

const rowOf = (record: Registrar.ZoneRecord): Effect.Effect<Row, Failure.ModuleError> => {
  const row = (type: string, address: string, mail: Pick<Row, "mxpref"> = {}) =>
    Effect.succeed({
      name: record.host,
      type,
      address,
      ttl: globalThis.String(Math.min(record.ttl, longestTtl)),
      ...mail,
    });
  return Registrar.ZoneRecord.match(record, {
    A: ({ address }) => row("A", address),
    AAAA: ({ address }) => row("AAAA", address),
    CNAME: ({ target }) => row("CNAME", `${target}.`),
    MX: ({ priority, target }) => row("MX", `${target}.`, { mxpref: globalThis.String(priority) }),
    TXT: ({ text }) => row("TXT", text),
    SRV: () => Failure.unsupported("Namecheap cannot be told of records of the kind SRV."),
    Redirect: ({ isPermanent, url }) => row(isPermanent ? "URL301" : "URL", url.href),
    Frame: ({ url }) => row("FRAME", url.href),
  });
};

const lineOf = ({ address, name, type }: Row): string => `${name} ${type} ${address}`;

/** With these the records of a domain say where its mail goes. With any other a mail service has it. */
const ownMail = HashSet.make("NONE", "MX", "MXE");
const isForMail = ({ type }: Row): boolean => type === "MX" || type === "MXE";

const inParts = (name: Domain.HostName): Parameters => {
  const [SLD, TLD] = Registrar.split(name);
  return { SLD, TLD };
};

const connect = (http: Http.Http["Service"], settings: typeof Settings.Type) => {
  const host = settings.sandbox ? "api.sandbox.namecheap.com" : "api.namecheap.com";

  const run = Effect.fn("Namecheap.run")(function* (command: string, parameters: Parameters) {
    const answer = yield* Http.exchange(
      http.verifying,
      HttpClientRequest.post(`https://${host}/xml.response`).pipe(
        HttpClientRequest.bodyUrlParams({
          ApiUser: settings.apiUser,
          ApiKey: settings.apiKey,
          UserName: settings.account || settings.apiUser,
          ClientIp: settings.clientIp,
          Command: `namecheap.${command}`,
          ...parameters,
        }),
      ),
    );
    const [{ status }] = yield* elements([], Outcome)(answer);
    if (status === "OK") return answer;
    const errors = yield* elements(["Errors", "Error"], Errors)(answer);
    const detail = pipe(
      errors,
      Array.map(({ number, text }) => `${text} (${number})`),
      Array.join("; "),
    );
    const mayPass = Array.some(errors, ({ number }) => HashSet.has(passing, number));
    return yield* mayPass ? Failure.unreachable(detail) : Failure.refused(detail);
  });

  /** Runs a command and reads the elements that a path in its result leads to. */
  const ask = <S extends Schema.Constraint>(
    command: string,
    parameters: Parameters,
    path: ReadonlyArray<string>,
    schema: S,
  ) => Effect.flatMap(run(command, parameters), elements(["CommandResponse", ...path], schema));

  /** Runs a command whose result says in an attribute whether it was obeyed. */
  const order = (command: string, parameters: Parameters, result: string, attribute: string) =>
    ask(command, parameters, [result], Schema.Tuple([Schema.Struct({ [attribute]: Flag })])).pipe(
      Effect.flatMap(([outcome]) => (outcome[attribute] === true ? Effect.void : Failure.refused(noReason))),
    );

  const details = Effect.fn("Namecheap.details")(function* (name: Domain.HostName) {
    const answer = yield* run("domains.getInfo", { DomainName: name });
    const read = <S extends Schema.Constraint>(path: ReadonlyArray<string>, schema: S) =>
      elements(["CommandResponse", "DomainGetInfoResult", ...path], schema)(answer);
    const [{ status }] = yield* read([], Details);
    const [{ text: expiresOn }] = yield* read(["DomainDetails", "ExpiredDate"], Expiry);
    const nameservers = yield* read(["DnsDetails", "Nameserver"], Any);
    return {
      status: status === "Expired" ? "expired" : "active",
      expiresOn,
      nameservers: Array.map(sound(Nameserver)(nameservers), Struct.get("text")),
    } satisfies Partial<Registrar.Information>;
  });

  /** How the latest transfer to the account stands, unless it has brought the domain. */
  const transferOf = (name: Domain.HostName) =>
    ask(
      "domains.transfer.getList",
      { ListType: "ALL", SearchTerm: name, SortBy: "TRANSFERDATE_DESC", PageSize: 100 },
      ["TransferGetListResult", "Transfer"],
      Any,
    ).pipe(
      Effect.map((transfers) =>
        pipe(
          Array.findFirst(sound(ListedTransfer)(transfers), ({ domainname }) => domainname === name),
          Option.filter(({ status }) => status !== "COMPLETED"),
          Option.map(({ status, statusdescription }) =>
            status === "CANCELLED" ? Registrar.didNotCome(statusdescription) : Registrar.onItsWay,
          ),
        ),
      ),
    );

  /** Not every registry has such a lock. */
  const isLocked = (name: Domain.HostName) =>
    ask("domains.getRegistrarLock", { DomainName: name }, ["DomainGetRegistrarLockResult"], Lock).pipe(
      Effect.map(([{ registrarlockstatus }]) => registrarlockstatus),
      Effect.catchIf(Failure.isRefusal, () => Effect.succeed(null)),
    );

  const find = (name: Domain.HostName) =>
    Registrar.findOrAwait(
      Effect.flatMap(details(name), (known) =>
        Effect.map(isLocked(name), (locked) => ({ ...known, isLocked: locked })),
      ),
      transferOf(name),
    );

  const hostsOf = (name: Domain.HostName) =>
    ask("domains.dns.getHosts", inParts(name), ["DomainDNSGetHostsResult"], Hosts).pipe(
      Effect.map(([{ emailtype, isusingourdns, within }]) => ({
        isServed: isusingourdns,
        emailType: emailtype,
        rows: within,
      })),
    );

  /** Replaces all records. Where the mail goes stays as it is if it is not told. */
  const setHosts = (name: Domain.HostName, rows: ReadonlyArray<Row>, emailType: string | undefined) =>
    order(
      "domains.dns.setHosts",
      {
        ...inParts(name),
        EmailType: emailType,
        ...numbered(
          Array.map(rows, (row) => ({
            HostName: row.name,
            RecordType: row.type,
            Address: row.address,
            MXPref: row.mxpref,
            TTL: row.ttl,
          })),
        ),
      },
      "DomainDNSSetHostsResult",
      "issuccess",
    );

  /** Namecheap keeps nothing for a domain that uses other name servers, and may refuse to say so. */
  const unlessElsewhere = <A, B>(name: Domain.HostName, asked: Effect.Effect<A, Failure.ModuleError>, otherwise: B) =>
    Effect.catchIf(asked, Failure.isRefusal, (refusal) =>
      Effect.flatMap(
        ask("domains.dns.getList", inParts(name), ["DomainDNSGetListResult"], Delegation),
        ([{ isusingourdns }]) => (isusingourdns ? Effect.fail(refusal) : Effect.succeed(otherwise)),
      ),
    );

  const forwardsOf = (name: Domain.HostName) =>
    Effect.map(
      ask(
        "domains.dns.getEmailForwarding",
        { DomainName: name },
        ["DomainDNSGetEmailForwardingResult", "Forward"],
        Schema.Array(Schema.Struct({ mailbox: Schema.Unknown, text: Schema.Unknown })),
      ),
      (found) => sound(Registrar.Forward)(Array.map(found, ({ mailbox, text }) => ({ mailbox, target: text }))),
    );

  /**
   * Has the mail of a domain go to the servers that forward it, as forwards
   * have no effect before. That would delete records for mail, and leave a
   * mailbox without its mail, which nobody has asked for.
   */
  const leadToForwards = Effect.fn("Namecheap.leadToForwards")(function* (name: Domain.HostName) {
    const { emailType = "NONE", rows } = yield* hostsOf(name);
    if (emailType === "FWD") return;
    yield* Array.some(rows, isForMail) || !HashSet.has(ownMail, emailType)
      ? Failure.refused(
          `The mail of the domain goes elsewhere (${emailType}). Namecheap can only forward it if there are no MX records and no other mail service.`,
        )
      : setHosts(name, rows, "FWD");
  });

  /** The contacts, and beside them what some registries want to know. */
  const contactsOf = (name: Domain.HostName) =>
    ask("domains.getContacts", { DomainName: name }, ["DomainContactsResult", "*"], ContactParts).pipe(
      Effect.map((parts): Told => Record.fromEntries(Array.map(parts, ({ tag, texts }) => [tag, texts]))),
    );

  /** The number of the privacy that a domain has or, as it has none, of a free one that it is given. */
  const privacyFor = Effect.fn("Namecheap.privacyFor")(function* (name: Domain.HostName, known: string) {
    if (known !== "" && known !== "0") return known;
    const free = yield* ask(
      "whoisguard.getList",
      { ListType: "FREE", PageSize: 100 },
      ["WhoisguardGetListResult", "Whoisguard"],
      Any,
    );
    // Some have expired. One that has no end yet was never used.
    const last = pipe(
      sound(FreePrivacy)(free),
      Array.sortWith(
        ({ expires = "" }) => Option.getOrElse(Schema.decodeOption(Day)(expires), () => "9999-12-31"),
        Order.flip(Order.String),
      ),
      Array.head,
    );
    if (Option.isNone(last)) {
      return yield* Failure.refused("The domain has no privacy at Namecheap, and the account has none that is free.");
    }
    const { id } = last.value;
    yield* order("whoisguard.allot", { WhoisguardID: id, DomainName: name }, "WhoisguardAllotResult", "issuccess");
    return id;
  });

  /** The address of a name server below a domain. Empty if it has none, for which Namecheap has no word of its own. */
  const addressOf = (domain: Domain.HostName, server: Domain.HostName) =>
    ask("domains.ns.getInfo", { ...inParts(domain), Nameserver: server }, ["DomainNSInfoResult"], HostAddress).pipe(
      Effect.map(([{ ip = "" }]) => ip),
      Effect.catchIf(Failure.isRefusal, () => Effect.succeed("")),
    );

  /** What a year costs below each extension. All at once would be too long an answer. */
  const costsOf = (action: string) =>
    ask(
      "users.getPricing",
      { ProductType: "DOMAIN", ActionName: action },
      ["UserGetPricingResult", "ProductType", "ProductCategory"],
      Any,
    ).pipe(
      Effect.map((categories) =>
        pipe(
          sound(PriceCategory)(categories),
          Array.filter(({ name }) => String.toUpperCase(name) === action),
          Array.flatMap(({ within }) => sound(PricedExtension)(within)),
          Array.flatMap(({ name, within }) =>
            Array.map(
              Array.take(sound(PriceOfYear)(within), 1),
              ({
                additionalcost = BigDecimal.fromBigInt(0n),
                currency,
                price,
              }): readonly [Registrar.Extension, Registrar.Cost] => [
                name,
                { amount: BigDecimal.sum(price, additionalcost), currency },
              ],
            ),
          ),
          HashMap.fromIterable,
        ),
      ),
    );

  return {
    run,
    ask,
    order,
    details,
    find,
    hostsOf,
    setHosts,
    unlessElsewhere,
    forwardsOf,
    leadToForwards,
    contactsOf,
    privacyFor,
    addressOf,
    costsOf,
  };
};

export const namecheap = Registrar.make({
  settings: Settings,
  abilities: ["contacts", "forwards", "idProtection", "hosts", "restore", "inventory", "prices", "premium", "idn"],
  recordKinds: ["A", "AAAA", "CNAME", "MX", "TXT", "Redirect", "Frame"],
  fields: Registrar.Attributes.askedIn(attributes),
  open: (settings) =>
    Effect.map(Http.Http, (http) => {
      const account = connect(http, settings);
      const { addressOf, ask, contactsOf, costsOf, details, find, forwardsOf, hostsOf, order, run } = account;
      return {
        isTest: settings.sandbox,
        check: Effect.fn("Namecheap.check")(function* (names) {
          const answers = yield* Effect.forEach(Array.chunksOf(names, mostNames), (some) =>
            ask("domains.check", { DomainList: Array.join(some, ",") }, ["DomainCheckResult"], Any),
          );
          const checks = sound(Check)(Array.flatten(answers));
          return Array.map(names, (name) => {
            const found = Array.findFirst(checks, ({ domain }) => domain === name);
            return {
              name,
              // In the first days of an extension names cost a fee that no order here can pay.
              isAvailable: Option.exists(found, ({ available, eapfee }) => available && costOf(eapfee) === null),
              premium: pipe(
                found,
                Option.filter(Struct.get("ispremiumname")),
                Option.match({
                  onNone: () => null,
                  onSome: ({ premiumregistrationprice, premiumrenewalprice }) => ({
                    register: costOf(premiumregistrationprice),
                    renew: costOf(premiumrenewalprice),
                  }),
                }),
              ),
            };
          });
        }),
        register: ({ contacts, fields, idProtection, language, name, nameservers, premium, years }) =>
          Effect.flatMap(priceOf(premium), (price) =>
            Registrar.orderOnce(
              find(name),
              ask(
                "domains.create",
                {
                  DomainName: name,
                  Years: years,
                  Nameservers: Array.isReadonlyArrayEmpty(nameservers) ? undefined : Array.join(nameservers, ","),
                  AddFreeWhoisguard: yesOrNo(idProtection),
                  WGEnabled: yesOrNo(idProtection),
                  IdnCode: language === null ? undefined : languageCodes[language],
                  ...price,
                  ...contactsIn(contacts),
                  ...Registrar.Attributes.toldOf(attributes, name, fields),
                },
                ["DomainCreateResult"],
                Creation,
              ),
            ),
          ).pipe(
            Effect.flatMap(
              Option.match({
                onNone: () => Effect.succeed("active" as const),
                onSome: ([{ nonrealtimedomain: isLater, registered }]) =>
                  registered
                    ? Effect.succeed(isLater === true ? ("pending_registration" as const) : ("active" as const))
                    : Failure.refused(noReason),
              }),
            ),
          ),
        // The domain keeps its contacts, what its registry was told and its nameservers, and gets one year, whatever was ordered.
        transfer: ({ authCode, idProtection, name }) =>
          Registrar.orderOnce(
            find(name),
            ask(
              "domains.transfer.create",
              {
                DomainName: name,
                Years: 1,
                EPPCode: authCode ?? undefined,
                AddFreeWhoisguard: yesOrNo(idProtection),
                WGenable: yesOrNo(idProtection),
              },
              ["DomainTransferCreateResult"],
              Transfer,
            ).pipe(
              Effect.flatMap(([{ statusdescription, transfer }]) =>
                transfer === false ? Failure.refused(statusdescription ?? noReason) : Effect.void,
              ),
            ),
          ).pipe(Effect.asVoid),
        renew: Effect.fn("Namecheap.renew")(function* ({ expiresOn, name, premium, years }) {
          const known = yield* details(name);
          if (Registrar.isRenewed(expiresOn, known.expiresOn)) return;
          const price = yield* priceOf(premium);
          yield* order("domains.renew", { DomainName: name, Years: years, ...price }, "DomainRenewResult", "renew");
        }),
        find,
        setNameservers: (name, nameservers) =>
          Array.isReadonlyArrayEmpty(nameservers)
            ? order("domains.dns.setDefault", inParts(name), "DomainDNSSetDefaultResult", "updated")
            : order(
                "domains.dns.setCustom",
                { ...inParts(name), Nameservers: Array.join(nameservers, ",") },
                "DomainDNSSetCustomResult",
                "updated",
              ),
        setLock: (name, isLocked) =>
          order(
            "domains.setRegistrarLock",
            { DomainName: name, LockAction: isLocked ? "LOCK" : "UNLOCK" },
            "DomainSetRegistrarLockResult",
            "issuccess",
          ),
        contacts: {
          get: (name) =>
            Effect.flatMap(contactsOf(name), (told) =>
              Effect.all({
                registrant: recordedIn(told, "registrant"),
                admin: recordedIn(told, "admin"),
                tech: recordedIn(told, "tech"),
                billing: recordedIn(told, "billing"),
              }),
            ),
          set: Effect.fn("Namecheap.contacts.set")(function* (name, contacts, fields) {
            // Some registries want more than contacts, such as a reason to have the domain. What is not given stays.
            const { CurrentAttributes: more = {} } = yield* contactsOf(name);
            yield* order(
              "domains.setContacts",
              {
                DomainName: name,
                ...Record.filter(more, String.isNonEmpty),
                ...Registrar.Attributes.toldOf(attributes, name, fields),
                ...contactsIn(contacts),
              },
              "DomainSetContactResult",
              "issuccess",
            );
          }),
        },
        records: {
          get: (name) =>
            account.unlessElsewhere(
              name,
              Effect.map(hostsOf(name), ({ isServed, rows }) => ({
                isServed,
                records: isServed ? Array.getSomes(Array.map(rows, recordOf)) : null,
                others: pipe(
                  Array.filter(rows, (row) => Option.isNone(recordOf(row))),
                  Array.map(lineOf),
                ),
              })),
              { isServed: false, records: null, others: [] },
            ),
          set: Effect.fn("Namecheap.records.set")(function* (name, records: ReadonlyArray<Registrar.ZoneRecord>) {
            const wanted = Array.dedupe(yield* Effect.forEach(records, rowOf));
            const { emailType, rows } = yield* hostsOf(name);
            const present = yield* Effect.forEach(Array.getSomes(Array.map(rows, recordOf)), rowOf);
            if (Registrar.haveSame(wanted, present)) return;
            const others = Array.filter(rows, (row) => Option.isNone(recordOf(row)));
            // Namecheap drops records for mail unless the mail goes where they say.
            const isMailNew = Array.some(Array.difference(wanted, present), isForMail);
            yield* account.setHosts(name, [...wanted, ...others], isMailNew ? "MX" : emailType);
          }),
        },
        forwards: {
          get: (name) =>
            account.unlessElsewhere(
              name,
              Effect.map(Effect.all([hostsOf(name), forwardsOf(name)]), ([{ isServed }, forwards]) => ({
                isServed,
                forwards: isServed ? forwards : null,
              })),
              { isServed: false, forwards: null },
            ),
          set: Effect.fn("Namecheap.forwards.set")(function* (name, forwards: ReadonlyArray<Registrar.Forward>) {
            if (Array.isReadonlyArrayNonEmpty(forwards)) yield* account.leadToForwards(name);
            const present = yield* account.unlessElsewhere(name, forwardsOf(name), []);
            if (Registrar.haveSame(forwards, present)) return;
            yield* order(
              "domains.dns.setEmailForwarding",
              {
                DomainName: name,
                ...numbered(Array.map(forwards, ({ mailbox, target }) => ({ mailbox, ForwardTo: target }))),
              },
              "DomainDNSSetEmailForwardingResult",
              "issuccess",
            );
          }),
        },
        idProtection: Effect.fn("Namecheap.idProtection")(function* (name, isOn) {
          const [{ enabled, texts }] = yield* ask(
            "domains.getInfo",
            { DomainName: name },
            ["DomainGetInfoResult", "Whoisguard"],
            Privacy,
          );
          if ((String.toLowerCase(enabled) === "true") === isOn) return;
          const { ID = "" } = texts;
          if (!isOn) {
            yield* order("whoisguard.disable", { WhoisguardID: ID }, "WhoisguardDisableResult", "issuccess");
            return;
          }
          // Mail to the address that others see instead goes on to the registrant.
          const { email } = yield* recordedIn(yield* contactsOf(name), "registrant");
          yield* order(
            "whoisguard.enable",
            { WhoisguardID: yield* account.privacyFor(name, ID), ForwardedToEmail: email },
            "WhoisguardEnableResult",
            "issuccess",
          );
        }),
        hosts: {
          list: () => Effect.succeed(null),
          put: Effect.fn("Namecheap.hosts.put")(function* (domain, { addresses, name }) {
            const [first, ...others] = addresses;
            const IP =
              Schema.is(Registrar.Ipv4)(first) && Array.isReadonlyArrayEmpty(others)
                ? first
                : yield* Failure.unsupported(
                    "A name server has exactly one address at Namecheap, and that is an IPv4 address.",
                  );
            const known = yield* addressOf(domain, name);
            if (known === IP) return;
            const wanted = { ...inParts(domain), Nameserver: name, IP };
            yield* known === ""
              ? order("domains.ns.create", wanted, "DomainNSCreateResult", "issuccess")
              : order("domains.ns.update", { ...wanted, OldIP: known }, "DomainNSUpdateResult", "issuccess");
          }),
          remove: (domain, host) =>
            order(
              "domains.ns.delete",
              { ...inParts(domain), Nameserver: host },
              "DomainNSDeleteResult",
              "issuccess",
            ).pipe(
              // It may be gone already. The domain is asked for as well, as without it there is no name server either.
              Effect.catchIf(Failure.isRefusal, (refusal) =>
                details(domain).pipe(
                  Effect.andThen(addressOf(domain, host)),
                  Effect.flatMap((known) => (known === "" ? Effect.void : Effect.fail(refusal))),
                ),
              ),
            ),
        },
        restore: (name, premium) =>
          Effect.flatMap(priceOf(premium), (price) =>
            Registrar.orderOnce(
              find(name),
              order("domains.reactivate", { DomainName: name, ...price }, "DomainReactivateResult", "issuccess"),
            ),
          ),
        inventory: Registrar.everyPage((page) =>
          Effect.gen(function* () {
            const answer = yield* run("domains.getList", { Page: page, PageSize: mostDomains, SortBy: "NAME" });
            const read = (path: ReadonlyArray<string>) => elements(["CommandResponse", ...path], Any)(answer);
            const [total] = sound(Total)(yield* read(["Paging", "TotalItems"]));
            return {
              some: Array.map(
                sound(Owned)(yield* read(["DomainGetListResult", "Domain"])),
                ({ expires = null, name }) => ({
                  name,
                  expiresOn: expires,
                  // What is called locked there is what a registry or a dispute holds, and not what its owner has locked.
                  isLocked: null,
                }),
              ),
              total: total?.text,
            };
          }),
        ),
        prices: Effect.map(
          Effect.all({
            register: costsOf("REGISTER"),
            transfer: costsOf("TRANSFER"),
            renew: costsOf("RENEW"),
            restore: costsOf("REACTIVATE"),
          }),
          (costs) => {
            const extensions = Array.dedupe(
              Array.flatMap(Record.values(costs), (some) => Array.fromIterable(HashMap.keys(some))),
            );
            return Array.map(extensions, (extension) => ({
              extension,
              ...Record.map(costs, (some) => Option.getOrNull(HashMap.get(some, extension))),
            }));
          },
        ),
      };
    }),
});
