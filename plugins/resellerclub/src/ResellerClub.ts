/**
 * ResellerClub and its kin, which run the system of LogicBoxes. What only reads
 * is asked for by GET, the rest is posted as a form. Errors come with any
 * status and are told by fields of the answer.
 *
 * Orders belong to a customer, and the people of a domain are contacts with a
 * number. All domains are ordered for the one customer that the operator names
 * in the settings, whose contacts are used again for the same people. Registries
 * that want contacts of a kind of their own, as those of some countries do,
 * refuse them.
 */
import { Domain, Failure, Http, Registrar, Setting } from "@nmnmcc/wsctl/plugin";
import {
  Array,
  BigDecimal,
  DateTime,
  Effect,
  Equal,
  HashSet,
  Option,
  pipe,
  Record,
  Ref,
  Result,
  Schema,
  Stream,
  String,
  Struct,
} from "effect";
import { HttpClientRequest, type UrlParams } from "effect/http";

import { ofContact, ofOrder } from "./attributes.ts";

const Settings = Schema.Struct({
  resellerId: Setting.Line,
  customerId: Setting.Line,
  sandbox: Setting.Flag,
  apiKey: Setting.Secret,
});

/** Of more extensions of one registry at once ResellerClub says that it does not know. */
const mostExtensions = 5;
/** How many records or contacts are told at once. */
const pageSize = 50;
/** How many orders a search tells of at once. */
const mostOrders = 500;
/** For how many seconds others may remember a record at least. ResellerClub refuses less. */
const shortestTtl = 7200;

type Parameters = Readonly<Record<string, UrlParams.Coercible | ReadonlyArray<string>>>;

/** A number that may be written as text. */
const Whole = Schema.Union([Schema.Int, Schema.FiniteFromString.check(Schema.isInt())]);
/** Text that may be written as a number, such as a telephone number. */
const Text = Schema.Union([Schema.String, Schema.Finite]);
/** Yes or no, which may be written as text. */
const Flag = Schema.Union([Schema.Boolean, Schema.String]);
const isYes = (flag: typeof Flag.Type | undefined): boolean => `${flag}` === "true";

/** Things by their names, of which each is looked at on its own, so that an odd one does not spoil the others. */
const Things = Schema.Record(Schema.String, Schema.Unknown);

const Mistake = Schema.Struct({
  status: Schema.String.check(Schema.isPattern(/^(error|failed)$/i)),
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  msg: Schema.optionalKey(Schema.String),
  actionstatusdesc: Schema.optionalKey(Schema.String),
});
/** The records of a domain are refused without a status. What is done says elsewhere that there is no error. */
const BareFailure = Schema.Struct({
  status: Schema.optionalKey(Schema.Never),
  error: Schema.String.check(Schema.isPattern(/^(?!NoError$)/i)),
});

const Action = Schema.Struct({
  actionstatus: Schema.optionalKey(Schema.String),
  actionstatusdesc: Schema.optionalKey(Schema.String),
});

const Check = Schema.Struct({
  status: Schema.String,
  /** The costs are told only of names for which the registry wants more. */
  costHash: Schema.optionalKey(Things),
});

const Costs = Schema.Struct({
  create: Schema.optionalKey(Text),
  renew: Schema.optionalKey(Text),
  sellingCurrencySymbol: Schema.optionalKey(Domain.CurrencyCode),
});
const PremiumCheck = Schema.Struct({
  premium: Flag,
  /** What the reseller pays. The costs beside it are what customers pay. */
  resellerCostPriceHash: Schema.optionalKey(Costs),
});
const Reseller = Schema.Struct({ parentsellingcurrencysymbol: Domain.CurrencyCode });

const Nameservers = Schema.Array(Domain.HostName);

const Order = Schema.StructWithRest(
  Schema.Struct({
    orderid: Whole,
    currentstatus: Schema.String,
    /** What was last asked for. */
    actiontype: Schema.optionalKey(Schema.String),
    /** In seconds since 1970. An order that is not finished has none. */
    endtime: Schema.optionalKey(Whole),
    orderstatus: Schema.optionalKey(Schema.Union([Schema.Array(Schema.String), Schema.String])),
    domsecret: Schema.optionalKey(Schema.RedactedFromValue(Schema.NonEmptyString)),
    isprivacyprotected: Schema.optionalKey(Flag),
  }),
  [Schema.Record(Schema.TemplateLiteral(["ns", Schema.Int]), Schema.Union([Domain.HostName, Schema.Literal("")]))],
);
type Order = typeof Order.Type;

/** An order as a search tells of it. */
const Found = Schema.Struct({
  "entity.description": Domain.HostName,
  "entity.currentstatus": Schema.String,
  "orders.endtime": Schema.optionalKey(Whole),
  "orders.transferlock": Schema.optionalKey(Flag),
});

const Verifiable = Schema.Struct({ orderid: Whole, raaVerificationStatus: Schema.optionalKey(Schema.String) });
const ChangeOfRegistrant = Schema.Struct({ "task-status": Schema.optionalKey(Schema.String) });
/** The name servers below the domain with their addresses. */
const Parent = Schema.Struct({
  orderid: Whole,
  cns: Schema.optionalKey(Schema.Record(Schema.String, Schema.Union([Schema.Array(Schema.String), Schema.String]))),
});

const maybeMissing = Schema.optionalKey(Text);
const Person = Schema.Struct({
  name: maybeMissing,
  company: maybeMissing,
  emailaddr: maybeMissing,
  address1: maybeMissing,
  address2: maybeMissing,
  city: maybeMissing,
  state: maybeMissing,
  country: maybeMissing,
  zip: maybeMissing,
  telnocc: maybeMissing,
  telno: maybeMissing,
});
const People = Schema.Struct({
  orderid: Whole,
  registrantcontactid: Whole,
  admincontactid: Schema.optionalKey(Whole),
  techcontactid: Schema.optionalKey(Whole),
  billingcontactid: Schema.optionalKey(Whole),
  registrantcontact: Person,
  admincontact: Schema.optionalKey(Person),
  techcontact: Schema.optionalKey(Person),
  billingcontact: Schema.optionalKey(Person),
});
type People = typeof People.Type;
const FoundPerson = Schema.Struct({ entityid: Whole, ...Person.fields });

/** Rows have numbers for names and stand beside how many there are. */
const Page = Schema.StructWithRest(Schema.Struct({ recsindb: Schema.optionalKey(Whole) }), [Things]);
const Row = Schema.Struct({
  host: Schema.optionalKey(Schema.String),
  value: Text,
  timetolive: Whole,
  priority: Schema.optionalKey(Whole),
  weight: Schema.optionalKey(Whole),
  port: Schema.optionalKey(Whole),
});
type Row = typeof Row.Type;

/** Amounts by the number of years. */
const PricesOfAction = Schema.Struct({ "1": Schema.optionalKey(Text) });
const PricesOfProduct = Schema.Struct({
  addnewdomain: Schema.optionalKey(PricesOfAction),
  addtransferdomain: Schema.optionalKey(PricesOfAction),
  renewdomain: Schema.optionalKey(PricesOfAction),
  restoredomain: Schema.optionalKey(PricesOfAction),
});

const noReason = "ResellerClub did not do it and gives no reason.";

/** Those of several things that make sense. */
const sound =
  <S extends Schema.ConstraintDecoder<unknown>>(schema: S) =>
  (found: ReadonlyArray<unknown>): ReadonlyArray<S["Type"]> =>
    Array.getSomes(Array.map(found, (one) => Schema.decodeUnknownOption(schema)(one)));

/** Things by the names of domains, without what makes no sense. */
const byName =
  <S extends Schema.ConstraintDecoder<unknown>>(schema: S) =>
  (things: typeof Things.Type): ReadonlyArray<readonly [Domain.HostName, S["Type"]]> =>
    sound(Schema.Tuple([Domain.HostName, schema]))(Record.toEntries(things));

/** What an order that is not active anymore means. All other words are said of domains that exist. */
const over: Readonly<Record<string, Registrar.Information["status"]>> = {
  "pending delete restorable": "expired",
  deleted: "cancelled",
  archived: "cancelled",
};
const endOf = ({ currentstatus }: Pick<Order, "currentstatus">) => Record.get(over, String.toLowerCase(currentstatus));

const dayOf = (endtime: number | undefined): Domain.Days.CalendarDate | null =>
  pipe(
    Option.fromUndefinedOr(endtime),
    Option.flatMap((seconds) => DateTime.makeZoned(seconds * 1000, { timeZone: "UTC" })),
    Option.map(Domain.Days.ofInstant),
    Option.getOrNull,
  );

const nameserversOf = (order: Order): ReadonlyArray<Domain.HostName> =>
  pipe(
    Array.range(1, 13),
    Array.map((number) => order[`ns${number}`]),
    Array.filter(Schema.is(Domain.HostName)),
  );

/** The registrar lock, which LogicBoxes calls theft protection. */
const isLocked = ({ orderstatus = [] }: Order): boolean => Array.contains(Array.ensure(orderstatus), "transferlock");

const informationOf = (order: Order): Registrar.Information => {
  if (String.toLowerCase(order.currentstatus) === "inactive") {
    return order.actiontype === "AddTransferDomain" ? Registrar.onItsWay : Registrar.beingRegistered;
  }
  return {
    status: Option.getOrElse(endOf(order), () => "active" as const),
    expiresOn: dayOf(order.endtime),
    nameservers: nameserversOf(order),
    isLocked: isLocked(order),
  };
};

/** What some registries want to know, as `attr-name1`, `attr-value1`, `attr-name2` and so on. */
const attributes = (wanted: Readonly<Record<string, string>>): Parameters =>
  pipe(
    Record.toEntries(wanted),
    Array.flatMap(([name, value], index) => [
      [`attr-name${index + 1}`, name] as const,
      [`attr-value${index + 1}`, value] as const,
    ]),
    Record.fromEntries,
  );

/** An amount above zero, which stands for what is not offered. */
const costOf = (amount: typeof Text.Type | undefined, currency: Domain.CurrencyCode): Registrar.Cost | null =>
  pipe(
    BigDecimal.fromString(`${amount ?? ""}`),
    Option.filter(BigDecimal.isPositive),
    Option.match({ onNone: () => null, onSome: (known) => ({ amount: known, currency }) }),
  );

const unknownPremium: Registrar.Premium = { register: null, renew: null };

/** The registries that have no contact in a role, by the last part of their extensions. */
const withoutRole: Readonly<Record<Registrar.Role, HashSet.HashSet<string>>> = {
  registrant: HashSet.empty(),
  admin: HashSet.make("eu", "nz", "ru", "uk"),
  tech: HashSet.make("eu", "fr", "nz", "ru", "uk"),
  billing: HashSet.make("at", "berlin", "ca", "eu", "fr", "london", "nl", "nz", "ru", "uk"),
};
/** Stands for no contact. */
const nobody = -1;

const isWithout = (name: Domain.HostName, role: Registrar.Role): boolean =>
  HashSet.has(withoutRole[role], Array.lastNonEmpty(String.split(".")(name)));

const noCompany = "N/A";

/** A contact in the parameters of ResellerClub. */
const fieldsOf = (registrant: Registrar.Registrant) => {
  const contact = Registrar.contactOf(registrant);
  const { callingCode, national } = Domain.Phone.split(registrant.phone);
  return {
    name: Domain.nameOf(registrant),
    company: contact.organization || noCompany,
    email: contact.email,
    "address-line-1": contact.street,
    "address-line-2": contact.streetMore,
    city: contact.city,
    state: contact.state,
    country: contact.country,
    zipcode: contact.postcode,
    "phone-cc": callingCode,
    phone: national,
  };
};
type Fields = Readonly<Record<keyof ReturnType<typeof fieldsOf>, string>>;

/** The same fields have other names when they come back. */
const fieldsIn = (person: typeof Person.Type): Fields => {
  const of = (field: keyof typeof person) => `${person[field] ?? ""}`;
  return {
    name: of("name"),
    company: of("company"),
    email: of("emailaddr"),
    "address-line-1": of("address1"),
    "address-line-2": of("address2"),
    city: of("city"),
    state: of("state"),
    country: of("country"),
    zipcode: of("zip"),
    "phone-cc": of("telnocc"),
    phone: of("telno"),
  };
};

/** A contact that the customer keeps, and that any number of domains may have. */
interface Contact {
  readonly id: number;
  readonly fields: Fields;
}

/** Whether two contacts are the same, whatever capitals they are written with. */
const isSame = (one: Fields, other: Fields): boolean => {
  const plain = Record.map((text: string) => String.toLowerCase(String.trim(text)));
  return Equal.equals(plain(one), plain(other));
};

/** A contact in the form of wsctl. */
const personOf = (person: typeof Person.Type) => {
  const fields = fieldsIn(person);
  return Registrar.recordedOf({
    ...Domain.namesOf(fields.name, fields.country),
    organization: fields.company === noCompany ? "" : fields.company,
    email: fields.email,
    phone: `+${fields["phone-cc"]}${fields.phone}`,
    street: fields["address-line-1"],
    streetMore: fields["address-line-2"],
    city: fields.city,
    state: fields.state,
    postcode: fields.zipcode,
    country: fields.country,
  });
};

type Ids = Readonly<Record<Registrar.Role, number>>;

const idsIn = (people: People): Ids => ({
  registrant: people.registrantcontactid,
  admin: people.admincontactid ?? nobody,
  tech: people.techcontactid ?? nobody,
  billing: people.billingcontactid ?? nobody,
});

const contactsIn = (people: People): ReadonlyArray<Contact> => {
  const ids = idsIn(people);
  const inRole = (role: Registrar.Role): ReadonlyArray<Contact> => {
    const person = people[`${role}contact`];
    return person === undefined ? [] : [{ id: ids[role], fields: fieldsIn(person) }];
  };
  return Array.flatMap(Struct.keys(ids), inRole);
};

const inRoles = ({ admin, billing, registrant, tech }: Ids): Parameters => ({
  "reg-contact-id": registrant,
  "admin-contact-id": admin,
  "tech-contact-id": tech,
  "billing-contact-id": billing,
});

/** What the DNS service calls the kinds of records in the names of its calls. */
const kinds = { A: "ipv4", AAAA: "ipv6", CNAME: "cname", MX: "mx", TXT: "txt", SRV: "srv" } as const;

/** A record in the parameters of the DNS service. */
interface Entry {
  readonly kind: (typeof kinds)[keyof typeof kinds];
  readonly value: string;
  /** What tells it from others with the same value. */
  readonly more: Parameters;
  readonly priority: Parameters;
}

const cannotTell = ({ _tag }: Registrar.ZoneRecord) =>
  Failure.unsupported(`ResellerClub cannot be told of records of the kind ${_tag}.`);

const entryOf = (record: Registrar.ZoneRecord): Effect.Effect<Entry, Failure.ModuleError> => {
  const entry = (kind: Entry["kind"], value: string, priority: Parameters = {}, more: Parameters = {}) =>
    Effect.succeed({ kind, value, priority, more });
  return Registrar.ZoneRecord.match(record, {
    A: ({ address }) => entry(kinds.A, address),
    AAAA: ({ address }) => entry(kinds.AAAA, address),
    CNAME: ({ target }) => entry(kinds.CNAME, target),
    MX: ({ priority, target }) => entry(kinds.MX, target, { priority }),
    TXT: ({ text }) => entry(kinds.TXT, text),
    SRV: ({ port, priority, target, weight }) => entry(kinds.SRV, target, { priority }, { port, weight }),
    Redirect: cannotTell,
    Frame: cannotTell,
  });
};

/** Services are told with the domain, all others without it. */
const hostOf = (domain: Domain.HostName, { _tag, host }: Registrar.ZoneRecord): string =>
  _tag !== "SRV" ? host : host === "@" ? domain : `${host}.${domain}`;

const withoutDot = String.replace(/\.$/, "");

/** A host as wsctl writes it, however the DNS service does. */
const hostIn = (domain: Domain.HostName, host: string): string => {
  const plain = withoutDot(String.toLowerCase(host));
  if (plain === "" || plain === domain) return "@";
  return String.endsWith(`.${domain}`)(plain) ? String.slice(0, -domain.length - 1)(plain) : plain;
};

/** One address of the sixth version can be written in many ways. This is the shortest. */
const inShort = (address: Registrar.Ipv6): Registrar.Ipv6 =>
  pipe(
    Schema.decodeOption(Registrar.Ipv6)(
      String.replaceAll(/[[\]]/g, "")(URL.parse(`http://[${address}]/`)?.hostname ?? ""),
    ),
    Option.getOrElse(() => address),
  );

/** A record as the DNS service is able to keep it. */
const keptOf = (record: Registrar.ZoneRecord): Registrar.ZoneRecord => {
  const ttl = Math.max(record.ttl, shortestTtl);
  return record._tag === "AAAA" ? { ...record, ttl, address: inShort(record.address) } : { ...record, ttl };
};

/** A record that is there, of a kind that wsctl knows, and its value as it is written there. */
interface Known {
  readonly record: Registrar.ZoneRecord;
  readonly value: string;
}

/** What wsctl makes of a row, if it can: otherwise the row in one line. */
const knownOf =
  (domain: Domain.HostName, kind: string) =>
  (row: Row): Result.Result<Known, string> => {
    const value = `${row.value}`;
    const host = hostIn(domain, row.host ?? "");
    return pipe(
      Schema.decodeUnknownOption(Registrar.ZoneRecord)({
        _tag: kind,
        host,
        ttl: row.timetolive,
        address: value,
        target: withoutDot(value),
        text: value,
        priority: row.priority,
        weight: row.weight,
        port: row.port,
      }),
      Option.map((record) => ({ record: keptOf(record), value })),
      Result.fromOption(() => `${host} ${kind} ${value}`),
    );
  };

/**
 * What leads from the records that are there to those that are wanted: some
 * are changed, some have to go before others can come, and the rest goes when
 * all others are there, so that a failure in between loses as little as it can.
 */
const planOf = (present: ReadonlyArray<Known>, records: ReadonlyArray<Registrar.ZoneRecord>) => {
  const wanted = Array.dedupeWith(Array.map(records, keptOf), Registrar.isAlike);
  const missing = Array.filter(wanted, (one) => !Array.some(present, ({ record }) => Equal.equals(record, one)));
  const [changed, added] = Array.partition(missing, (record) =>
    pipe(
      Array.findFirst(present, (known) => Registrar.replaces(record, known.record)),
      Option.map((known) => ({ record, from: known.value })),
      Result.fromOption(() => record),
    ),
  );
  const surplus = Array.filter(present, (known) => !Array.some(wanted, (one) => Registrar.replaces(one, known.record)));
  const [inTheWay, left] = Array.partition(surplus, (known) =>
    Array.some(added, (record) => Registrar.excludes(record, known.record))
      ? Result.succeed(known)
      : Result.fail(known),
  );
  return { changed, inTheWay, added, left };
};

/**
 * What a product is called in the price list, with the extensions that it
 * stands for, as the table of product keys in the documentation has them.
 * Extensions that it does not name have no price here.
 */
const products: Readonly<Record<string, string>> = {
  domcno: "com",
  dombiz: "biz",
  dominfo: "info",
  domorg: "org",
  domus: "us",
  thirdleveldotau: "com.au net.au",
  thirdleveldotbz: "com.bz net.bz org.bz co.bz",
  thirdleveldotcn: "com.cn net.cn org.cn",
  thirdleveldotco: "com.co net.co nom.co",
  thirdleveldothn: "com.hn net.hn org.hn",
  thirdleveldotin: "co.in net.in org.in gen.in firm.in ind.in",
  thirdleveldotme: "co.me net.me org.me its.me priv.me",
  thirdleveldotnz: "co.nz net.nz org.nz",
  thirdleveldotru: "com.ru net.ru org.ru",
  thirdleveldotuk: "co.uk me.uk org.uk",
  indotnet: "in.net",
  premiumdotin: "web.in",
  centralniccncom: "cn.com",
  centralniccocom: "co.com",
  centralniccomde: "com.de",
  centralnicuscom: "us.com",
  centralnicbrcom: "br.com",
  centralnicgbnet: "gb.net",
  centralniczacom: "za.com",
  centralnicukcom: "uk.com",
  centralnicdotla: "la",
  centralnicpremium: "jpn.com sa.com se.net uk.net ru.com",
  centralnicstandard: "eu.com de.com ae.org",
  donutsgroup1: `
    reisen equipment gallery graphics lighting management support technology directory photos international agency
    report education institute exposed supplies supply gratis schule business network football run soccer fyi`,
  donutsgroup2: `
    fish chat media singles vision farm cab domains clothing estate watch computer enterprises construction
    contractors land events marketing builders town training rentals productions gripe boutique wtf fail florist
    repair house limited community catering cards cheap vacations foundation care properties industries parts
    services exchange digital direct place deals discount fitness church guide gifts immo money style school mba
    cafe express team show sarl plus`,
  donutsgroup3: `
    lease ventures holdings codes limo viajes diamonds voyage careers recipes university dating partners holiday
    financial expert cruises flights villas clinic surgery dental tienda condos maison capital engineering finance
    insure claims coach memorial tax fund furniture healthcare restaurant pizza legal bingo tennis delivery golf
    tours apartments wine hockey taxi theater jewelry vin salon`,
  dotchineseonline: "xn--3ds443g",
  dotmobile: "xn--6frz82g",
  dotchinesewebsite: "xn--fiq228c5hs",
  dotshabaka: "xn--ngbc5azd",
  dotbharat: "xn--h2brj9c",
  dotcyrillicorg: "xn--c1avg",
  dotchineseorg: "xn--nqv7f",
  dotsangathan: "xn--i1b6b1a6a2e",
};
/** The products of these extensions are called `dot` and the extension. */
const usualProducts = `
  asia berlin bid best buzz bz ca cc club cn co coop de desi es eu hn in me mn mobi name net nl nyc ooo pro pw
  quebec ru sc sx tel trade tv uk uno vc webcam ws xxx accountants casino credit creditcard energy gold investments
  loans pictures tires actor airforce army attorney auction band consulting dance degree democrat dentist engineer
  forsale futbol gives haus immobilien kaufen lawyer live market moda mortgage navy news ninja pub rehab republican
  reviews rip rocks sale social vet video black blue global green kim lgbt pink poker red shiksha vegas vote voto
  beer casa cooking country fashion fishing fit garden horse kiwi london rodeo surf vodka wedding work yoga audio
  blackfriday christmas click diet flowers game gift guitars help hiphop hosting juegos link lol photo pics
  property sexy tattoo build luxury men menu one bar college design host ink love online press rent rest site space
  tech website career jobs markets adult amsterdam archi bio capetown cymru durban irish joburg nagoya porn ski
  software soy studio tirol tokyo top wales wang wiki xyz photography systems center email company solutions tips
  today city business associates bike plumbing guru camera academy world toys camp kitchen shoes bargains coffee
  glass solar zone cool works cleaning tools cash life dog coupons`;

const extensionsOf = (text: string): ReadonlyArray<Registrar.Extension> =>
  Array.map(String.split(/\s+/)(String.trim(text)), (extension) => Registrar.Extension.make(`.${extension}`));

const productOf: ReadonlyArray<readonly [extension: Registrar.Extension, product: string]> = [
  ...Array.flatMap(Record.toEntries(products), ([product, text]) =>
    Array.map(extensionsOf(text), (extension) => [extension, product] as const),
  ),
  ...Array.map(extensionsOf(usualProducts), (extension) => [extension, `dot${String.slice(1)(extension)}`] as const),
];

/** Registries that want three letters for a language, as the list of Verisign has them. Some are older than ISO 639. */
const threeLetters = HashSet.make("com", "net", "name");
const languageCodes: Readonly<Record<string, string>> = {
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
  is: "ice",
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
  mi: "mao",
  mk: "mac",
  ml: "mal",
  mn: "mon",
  ms: "may",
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
  sr: "scc",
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
};

/** Registries that ask for the script rather than the language. */
const byScript = HashSet.fromIterable(
  String.split(" ")(
    "in.net pw eu.com gb.com qc.com de.com gb.net no.com hu.com uy.com za.com br.com se.com se.net uk.com uk.net ae.org sa.com kr.com us.com gr.com jpn.com cn.com ru.com",
  ),
);
const scriptCodes: Readonly<Record<string, string>> = {
  ar: "ara",
  be: "cyr",
  bg: "cyr",
  el: "gre",
  he: "heb",
  ja: "jpn",
  ko: "kor",
  lo: "lao",
  mk: "cyr",
  ru: "cyr",
  sr: "cyr",
  th: "tha",
  uk: "cyr",
  zh: "chi",
};

/** Registries that take one language or script only. */
const onlyLanguage: Readonly<Record<string, string>> = {
  ca: "fr",
  de: "de",
  es: "es",
  eu: "latin",
  "xn--3ds443g": "zh",
  "xn--c1avg": "ru",
  "xn--fiq228c5hs": "zh",
  "xn--h2brj9c": "hin-deva",
  "xn--i1b6b1a6a2e": "hin-deva",
  "xn--nqv7f": "zh-cn",
};

/** What the registry of a name calls its language. Most have the two letters of ISO 639, but another word for Japanese. */
const languageCodeOf = (name: Domain.HostName, language: string): string => {
  const [, extension] = Registrar.split(name);
  const only = onlyLanguage[extension];
  if (only !== undefined) return only;
  if (HashSet.has(threeLetters, extension)) return languageCodes[language] ?? language;
  if (HashSet.has(byScript, extension)) return scriptCodes[language] ?? "lat";
  if (extension === "org" && language === "zh") return "zh-cn";
  return language === "ja" ? "jp" : language;
};

const addressesOf = (texts: ReadonlyArray<string>): ReadonlyArray<Registrar.Ipv4 | Registrar.Ipv6> =>
  Array.map(sound(Schema.Union([Registrar.Ipv4, Registrar.Ipv6]))(texts), (address) =>
    Schema.is(Registrar.Ipv4)(address) ? address : inShort(address),
  );

const connect = (http: Http.Http["Service"], settings: typeof Settings.Type) => {
  const base = `https://${settings.sandbox ? "test.httpapi.com" : "httpapi.com"}/api`;
  const credentials = { "auth-userid": settings.resellerId, "api-key": settings.apiKey };

  const send = Effect.fn("ResellerClub.send")(function* (request: HttpClientRequest.HttpClientRequest) {
    const answer = yield* Http.exchange(http.verifying, request);
    const read = <S extends Schema.ConstraintDecoder<unknown>>(schema: S) =>
      Schema.decodeOption(Schema.fromJsonString(schema))(answer.text);
    const failure = read(Mistake);
    if (Option.isSome(failure)) {
      const { actionstatusdesc, error, message, msg } = failure.value;
      return yield* Failure.refused(message ?? error ?? msg ?? actionstatusdesc ?? noReason);
    }
    const bare = read(BareFailure);
    return Option.isSome(bare) ? yield* Failure.refused(bare.value.error) : answer;
  });

  const get = <S extends Schema.Constraint>(path: string, parameters: Parameters, schema: S) =>
    Effect.flatMap(
      send(HttpClientRequest.get(`${base}/${path}`, { urlParams: { ...credentials, ...parameters } })),
      Http.json(schema),
    );

  const post = <S extends Schema.Constraint>(path: string, parameters: Parameters, schema: S) =>
    Effect.flatMap(
      send(
        HttpClientRequest.post(`${base}/${path}`).pipe(
          HttpClientRequest.bodyUrlParams({ ...credentials, ...parameters }),
        ),
      ),
      Http.json(schema),
    );

  /** Has something done to a domain. It may be done later, which is told like success. */
  const act = (path: string, parameters: Parameters) =>
    post(path, parameters, Action).pipe(
      Effect.flatMap(({ actionstatus = "", actionstatusdesc = noReason }) =>
        String.toLowerCase(actionstatus) === "failed" ? Failure.refused(actionstatusdesc) : Effect.void,
      ),
    );

  /** What is known of a domain, as far as it is asked for. */
  const about = <S extends Schema.Constraint>(name: Domain.HostName, schema: S) =>
    get("domains/details-by-name.json", { "domain-name": name, options: "All" }, schema);
  const details = (name: Domain.HostName) => about(name, Order);

  /** Where the operator wants the domains of the customer to lead that have no other name servers. */
  const defaultNameservers = get(
    "domains/customer-default-ns.json",
    { "customer-id": settings.customerId },
    Nameservers,
  ).pipe(
    Effect.filterOrElse(Array.isReadonlyArrayNonEmpty, () =>
      Failure.refused("The customer has no default name servers at ResellerClub."),
    ),
  );
  const nameserversOr = (given: ReadonlyArray<Domain.HostName>) =>
    Array.isReadonlyArrayNonEmpty(given) ? Effect.succeed(given) : defaultNameservers;

  /** The contacts that the customer has with an address for mail. */
  const contactsWith = (email: string) =>
    get(
      "contacts/search.json",
      {
        "customer-id": settings.customerId,
        email,
        type: "Contact",
        status: "Active",
        "no-of-records": pageSize,
        "page-no": 1,
      },
      Things,
    ).pipe(
      Effect.map((answer) =>
        pipe(
          // They may stand side by side or within a list.
          Array.flatMap(Record.values(answer), (value) => Array.ensure(value)),
          sound(Things),
          // Their fields are told like `contact.name` and `entity.entityid`.
          Array.map(Record.mapKeys(String.replace(/^(contact|entity)\./, ""))),
          sound(FoundPerson),
          Array.map(({ entityid, ...person }): Contact => ({ id: entityid, fields: fieldsIn(person) })),
        ),
      ),
      // Whom ResellerClub does not find is added.
      Effect.catchIf(Failure.isRefusal, () => Effect.succeed([])),
    );

  /**
   * The numbers of contacts. Only those are added that neither the domain nor
   * the customer has, so that they do not pile up, and equal ones are one. But
   * ResellerClub does not tell what a registry was told of a contact, and takes
   * it only with a new one, so such a registrant is added each time.
   */
  const identify = Effect.fn("ResellerClub.identify")(function* (
    { contacts, fields: values, name }: Pick<Registrar.Transfer, "contacts" | "fields" | "name">,
    present: ReadonlyArray<Contact>,
    hasNobody: (role: Registrar.Role) => boolean,
  ) {
    const told = Registrar.Attributes.toldOf(ofContact, name, values);
    const known = yield* Ref.make(present);
    const idOf = Effect.fnUntraced(function* (role: Registrar.Role) {
      if (hasNobody(role)) return nobody;
      const fields = fieldsOf(contacts[role]);
      const own = role === "registrant" ? told : {};
      const isNew = !Record.isEmptyRecord(own);
      const among = Array.findFirst<Contact>((one) => isSame(one.fields, fields));
      const found = among(isNew ? [] : yield* Ref.get(known));
      if (Option.isSome(found)) return found.value.id;
      const kept = among(isNew ? [] : yield* contactsWith(fields.email));
      const id = Option.isSome(kept)
        ? kept.value.id
        : yield* post(
            "contacts/add.json",
            {
              "customer-id": settings.customerId,
              type: "Contact",
              ...fields,
              "address-line-2": fields["address-line-2"] || undefined,
              ...attributes(own),
            },
            Whole,
          );
      yield* Ref.update(known, Array.append({ id, fields }));
      return id;
    });
    return yield* Effect.all({
      registrant: idOf("registrant"),
      admin: idOf("admin"),
      tech: idOf("tech"),
      billing: idOf("billing"),
    });
  });

  /** Orders a domain at the expense of the reseller, without an invoice for the customer. */
  const order = (
    path: string,
    { contacts, fields, idProtection, name }: Pick<Registrar.Transfer, "contacts" | "fields" | "idProtection" | "name">,
    own: Effect.Effect<Parameters, Failure.ModuleError>,
  ) =>
    Registrar.orderOnce(
      Effect.map(details(name), informationOf),
      Effect.gen(function* () {
        const parameters = yield* own;
        const ids = yield* identify({ contacts, fields, name }, [], (role) => isWithout(name, role));
        yield* act(path, {
          "domain-name": name,
          "customer-id": settings.customerId,
          ...inRoles(ids),
          "invoice-option": "NoInvoice",
          "purchase-privacy": idProtection,
          "protect-privacy": idProtection,
          // Renewals are ordered by wsctl.
          "auto-renew": false,
          ...parameters,
        });
      }),
    ).pipe(Effect.asVoid);

  /** The currency of what the reseller pays, which is the one that its parent sells for. */
  const currency = Effect.map(get("resellers/details.json", {}, Reseller), Struct.get("parentsellingcurrencysymbol"));

  /** What the operator pays for a name for which the registry wants more. */
  const premiumOf = Effect.fn("ResellerClub.premiumOf")(function* (name: Domain.HostName) {
    const { premium, resellerCostPriceHash: costs } = yield* get(
      "domains/premium-check.json",
      { "domain-name": name },
      PremiumCheck,
    );
    if (!isYes(premium) || costs === undefined) return unknownPremium;
    const charged = costs.sellingCurrencySymbol ?? (yield* currency);
    return { register: costOf(costs.create, charged), renew: costOf(costs.renew, charged) };
  });

  /** Goes on if a name costs no more than what was accepted, as an order does not say how much it may cost. */
  const accept = Effect.fn("ResellerClub.accept")(function* (
    name: Domain.HostName,
    action: keyof Registrar.Premium,
    accepted: Registrar.Cost | null,
  ) {
    if (accepted === null) return {};
    const { [action]: cost } = yield* premiumOf(name);
    const isAccepted =
      cost !== null && cost.currency === accepted.currency && !BigDecimal.isGreaterThan(cost.amount, accepted.amount);
    return isAccepted
      ? { premium: "true" }
      : yield* Failure.refused("ResellerClub does not sell the name at this price.");
  });

  /** One kind of the records of a domain. */
  const rowsOf = (name: Domain.HostName, type: string) =>
    Stream.paginate(1, (page) =>
      get(
        "dns/manage/search-records.json",
        { "domain-name": name, type, "no-of-records": pageSize, "page-no": page },
        Page,
      ).pipe(
        Effect.map(({ recsindb = 0, ...rows }) => {
          const some = sound(Row)(Record.values(rows));
          const isLast = Array.isReadonlyArrayEmpty(some) || page * pageSize >= recsindb;
          return [some, isLast ? Option.none() : Option.some(page + 1)] as const;
        }),
      ),
    ).pipe(Stream.runCollect);

  /** The records of a domain. The DNS service answers only after it has been activated for the domain. */
  const recordsOf = Effect.fn("ResellerClub.recordsOf")(function* (name: Domain.HostName, orderid: number) {
    const authorities = yield* Effect.catchIf(rowsOf(name, "NS"), Failure.isRefusal, () =>
      Effect.andThen(post("dns/activate.json", { "order-id": orderid }, Things), rowsOf(name, "NS")),
    );
    const found = yield* Effect.forEach(
      Struct.keys(kinds),
      (kind) => Effect.map(rowsOf(name, kind), Array.map(knownOf(name, kind))),
      { concurrency: "unbounded" },
    );
    const [known, odd] = Array.separate(Array.flatten(found));
    return { authorities, odd, known };
  });

  /**
   * Whether a domain uses the DNS service, whose name servers stand in the
   * records themselves. If none do, those are asked for that domains get there.
   */
  const isServed = Effect.fn("ResellerClub.isServed")(function* (
    domain: Domain.HostName,
    nameservers: ReadonlyArray<Domain.HostName>,
    authorities: ReadonlyArray<Row>,
  ) {
    const own = pipe(
      Array.filter(authorities, ({ host = "" }) => hostIn(domain, host) === "@"),
      Array.map(({ value }) => withoutDot(`${value}`)),
      sound(Domain.HostName),
    );
    const servers = Array.isReadonlyArrayNonEmpty(own)
      ? own
      : yield* Effect.catchIf(defaultNameservers, Failure.isRefusal, () => Effect.succeed([]));
    return (
      Array.isReadonlyArrayNonEmpty(nameservers) && Array.every(nameservers, (one) => Array.contains(servers, one))
    );
  });

  const hostsOf = (name: Domain.HostName) =>
    Effect.map(about(name, Parent), ({ cns = {}, orderid }) => ({
      orderid,
      hosts: Array.map(byName(Schema.Union([Schema.Array(Schema.String), Schema.String]))(cns), ([host, texts]) => ({
        name: host,
        addresses: addressesOf(Array.ensure(texts)),
      })),
    }));

  return {
    get,
    post,
    act,
    about,
    details,
    nameserversOr,
    identify,
    order,
    currency,
    premiumOf,
    accept,
    recordsOf,
    isServed,
    hostsOf,
  };
};

export const resellerclub = Registrar.make({
  settings: Settings,
  abilities: [
    "authCode",
    "contacts",
    "verification",
    "idProtection",
    "hosts",
    "release",
    "removal",
    "restore",
    "inventory",
    "prices",
    "premium",
    "suggestions",
    "idn",
  ],
  recordKinds: ["A", "AAAA", "CNAME", "MX", "TXT", "SRV"],
  fields: Registrar.Attributes.askedIn({ ...ofContact, ...ofOrder }),
  open: (settings) =>
    Effect.map(Http.Http, (http) => {
      const account = connect(http, settings);
      const { about, act, details, get, hostsOf, order, post } = account;

      /** Asks for one label with several extensions at once. */
      const checkLabel = (label: string, names: ReadonlyArray<Domain.HostName>) =>
        Effect.forEach(
          Array.chunksOf(Array.dedupe(Array.map(names, (name) => Registrar.split(name)[1])), mostExtensions),
          (tlds) => Effect.map(get("domains/available.json", { "domain-name": label, tlds }, Things), byName(Check)),
          { concurrency: "unbounded" },
        );

      const availabilityOf = Effect.fn("ResellerClub.availabilityOf")(function* (
        name: Domain.HostName,
        found: Option.Option<typeof Check.Type>,
      ) {
        if (Option.isNone(found) || found.value.status !== "available")
          return { name, isAvailable: false, premium: null };
        const { costHash } = found.value;
        if (costHash === undefined) return { name, isAvailable: true, premium: null };
        // In the first days of an extension names cost a fee that no order here can pay.
        if (Record.has(costHash, "early_access_fee")) return { name, isAvailable: false, premium: unknownPremium };
        const premium = yield* Effect.catchIf(account.premiumOf(name), Failure.isRefusal, () =>
          Effect.succeed(unknownPremium),
        );
        return { name, isAvailable: true, premium };
      });

      const modifyPrivacy = (orderid: number, isOn: boolean) =>
        act("domains/modify-privacy-protection.json", {
          "order-id": orderid,
          "protect-privacy": isOn,
          reason: isOn ? "The registrant wants to be hidden." : "The registrant wants to be shown.",
        });

      return {
        isTest: settings.sandbox,
        check: Effect.fn("ResellerClub.check")(function* (names) {
          const labels = Record.toEntries(Array.groupBy(names, (name) => Registrar.split(name)[0]));
          const answers = yield* Effect.forEach(labels, ([label, some]) => checkLabel(label, some));
          const known = Array.flatten(Array.flatten(answers));
          const checked = yield* Effect.forEach(
            Array.dedupe(names),
            (name) =>
              availabilityOf(
                name,
                Option.map(
                  Array.findFirst(known, ([one]) => one === name),
                  ([, check]) => check,
                ),
              ),
            { concurrency: "unbounded" },
          );
          return Array.getSomes(Array.map(names, (name) => Array.findFirst(checked, (one) => one.name === name)));
        }),
        register: ({ language, nameservers, premium, years, ...registration }) =>
          order(
            "domains/register.json",
            registration,
            Effect.gen(function* () {
              const { fields, name } = registration;
              const accepted = yield* account.accept(name, "register", premium);
              return {
                years,
                ns: yield* account.nameserversOr(nameservers),
                ...attributes({
                  ...Registrar.Attributes.toldOf(ofOrder, name, fields),
                  ...(language === null ? {} : { idnLanguageCode: languageCodeOf(name, language) }),
                  ...accepted,
                }),
              };
            }),
            // Whether the registry is still busy with it is known by the order.
          ).pipe(Effect.as("active" as const)),
        // A transfer gives one year, whatever was ordered.
        transfer: ({ authCode, nameservers, ...registration }) =>
          order(
            "domains/transfer.json",
            registration,
            Effect.succeed({ "auth-code": authCode ?? undefined, ns: nameservers }),
          ),
        renew: Effect.fn("ResellerClub.renew")(function* ({ expiresOn, name, premium, years }) {
          const known = yield* details(name);
          if (Registrar.isRenewed(expiresOn, dayOf(known.endtime))) return;
          const accepted = yield* account.accept(name, "renew", premium);
          yield* act("domains/renew.json", {
            "order-id": known.orderid,
            years,
            "exp-date": known.endtime,
            "invoice-option": "NoInvoice",
            // Whoever is hidden stays so for the new years.
            "purchase-privacy": isYes(known.isprivacyprotected),
            "auto-renew": false,
            ...attributes(accepted),
          });
        }),
        find: (name) => Effect.map(details(name), informationOf),
        setNameservers: Effect.fn("ResellerClub.setNameservers")(function* (name, nameservers) {
          const known = yield* details(name);
          const ns = yield* account.nameserversOr(nameservers);
          // ResellerClub refuses a change to what is there already.
          if (Registrar.haveSame(ns, nameserversOf(known))) return;
          yield* act("domains/modify-ns.json", { "order-id": known.orderid, ns });
        }),
        setLock: Effect.fn("ResellerClub.setLock")(function* (name, wanted) {
          const known = yield* details(name);
          if (isLocked(known) === wanted) return;
          const action = wanted ? "enable" : "disable";
          yield* act(`domains/${action}-theft-protection.json`, { "order-id": known.orderid });
        }),
        authCode: (name) =>
          Effect.flatMap(details(name), ({ domsecret }) =>
            domsecret === undefined
              ? Failure.refused("ResellerClub tells no code for this domain.")
              : Effect.succeed(domsecret),
          ),
        contacts: {
          get: Effect.fn("ResellerClub.contacts.get")(function* (name) {
            const { admincontact, billingcontact, registrantcontact, techcontact } = yield* about(name, People);
            // Some registries have no other contacts.
            const inRole = (person = registrantcontact) => personOf(person);
            return {
              registrant: inRole(),
              admin: inRole(admincontact),
              tech: inRole(techcontact),
              billing: inRole(billingcontact),
            };
          }),
          set: Effect.fn("ResellerClub.contacts.set")(function* (name, contacts, fields) {
            const people = yield* about(name, People);
            const present = idsIn(people);
            const ids = yield* account.identify(
              { contacts, fields, name },
              contactsIn(people),
              (role) => present[role] === nobody,
            );
            if (Equal.equals(ids, present)) return;
            yield* act("domains/modify-contact.json", { "order-id": people.orderid, ...inRoles(ids) });
          }),
        },
        verification: {
          get: Effect.fn("ResellerClub.verification.get")(function* (name) {
            const { orderid, raaVerificationStatus: status } = yield* about(name, Verifiable);
            const change = yield* post(
              "domains/irtp/verification/details.json",
              { "order-id": orderid },
              ChangeOfRegistrant,
            ).pipe(
              // Nothing is told if nobody has to agree, which only some registries ask for.
              Effect.catchIf(Failure.isRefusal, () => Effect.succeed<typeof ChangeOfRegistrant.Type>({})),
            );
            return {
              isVerified: status === "Verified" ? true : status === "Pending" || status === "Suspended" ? false : null,
              isChanging: change["task-status"] === "PENDING",
            };
          }),
          resend: Effect.fn("ResellerClub.verification.resend")(function* (name) {
            const { orderid } = yield* details(name);
            const isSent = yield* post("domains/raa/resend-verification.json", { "order-id": orderid }, Flag);
            yield* isYes(isSent) ? Effect.void : Failure.refused(noReason);
          }),
        },
        records: {
          get: Effect.fn("ResellerClub.records.get")(function* (name) {
            const known = yield* details(name);
            const { authorities, known: present, odd } = yield* account.recordsOf(name, known.orderid);
            return {
              isServed: yield* account.isServed(name, nameserversOf(known), authorities),
              records: Array.map(present, Struct.get("record")),
              others: [
                ...Array.map(authorities, ({ host = "", value }) => `${hostIn(name, host)} NS ${value}`),
                ...odd,
              ],
            };
          }),
          set: Effect.fn("ResellerClub.records.set")(function* (name, records: ReadonlyArray<Registrar.ZoneRecord>) {
            // Asked for before anything changes, as one of them may be refused.
            yield* Effect.forEach(records, entryOf);
            const { orderid } = yield* details(name);
            const { added, changed, inTheWay, left } = planOf((yield* account.recordsOf(name, orderid)).known, records);
            const change = Effect.fnUntraced(function* (
              action: string,
              record: Registrar.ZoneRecord,
              parametersOf: (entry: Entry) => Parameters,
            ) {
              const entry = yield* entryOf(record);
              yield* post(
                `dns/manage/${action}-${entry.kind}-record.json`,
                { "domain-name": name, host: hostOf(name, record), ...entry.more, ...parametersOf(entry) },
                Schema.Unknown,
              );
            });
            const remove = Effect.forEach(({ record, value }: Known) => change("delete", record, () => ({ value })));
            yield* Effect.forEach(changed, ({ from, record }) =>
              change("update", record, ({ priority, value }) => ({
                "current-value": from,
                "new-value": value,
                ttl: record.ttl,
                ...priority,
              })),
            );
            yield* remove(inTheWay);
            yield* Effect.forEach(added, (record) =>
              change("add", record, ({ priority, value }) => ({ value, ttl: record.ttl, ...priority })),
            );
            yield* remove(left);
          }),
        },
        idProtection: Effect.fn("ResellerClub.idProtection")(function* (name, isOn) {
          const { isprivacyprotected, orderid } = yield* details(name);
          if (isYes(isprivacyprotected) === isOn) return;
          const modify = modifyPrivacy(orderid, isOn);
          // What was never bought cannot be switched on. Whether it was is not told of a domain that does not use it.
          const buy = Effect.gen(function* () {
            yield* act("domains/purchase-privacy.json", { "order-id": orderid, "invoice-option": "NoInvoice" });
            const bought = yield* details(name);
            if (!isYes(bought.isprivacyprotected)) yield* modify;
          });
          yield* isOn ? Effect.catchIf(modify, Failure.isRefusal, () => buy) : modify;
        }),
        hosts: {
          list: (name) =>
            Effect.map(hostsOf(name), ({ hosts }) =>
              Array.flatMap(hosts, ({ addresses, name: host }): ReadonlyArray<Registrar.Host> =>
                Array.isReadonlyArrayNonEmpty(addresses) ? [{ name: host, addresses }] : [],
              ),
            ),
          put: Effect.fn("ResellerClub.hosts.put")(function* (name, { addresses, name: cns }: Registrar.Host) {
            const { hosts, orderid } = yield* hostsOf(name);
            const present = Array.flatMap(hosts, (one) => (one.name === cns ? one.addresses : []));
            const wanted = addressesOf(addresses);
            const missing = Array.difference(wanted, present);
            const surplus = Array.difference(present, wanted);
            const pairs = Array.zip(surplus, missing);
            const host = { "order-id": orderid, cns };
            yield* Effect.forEach(pairs, ([before, after]) =>
              act("domains/modify-cns-ip.json", { ...host, "old-ip": before, "new-ip": after }),
            );
            const more = Array.drop(missing, pairs.length);
            if (Array.isReadonlyArrayNonEmpty(more)) yield* act("domains/add-cns.json", { ...host, ip: more });
            const left = Array.drop(surplus, pairs.length);
            if (Array.isReadonlyArrayNonEmpty(left)) yield* act("domains/delete-cns-ip.json", { ...host, ip: left });
          }),
          remove: Effect.fn("ResellerClub.hosts.remove")(function* (name, cns) {
            const { hosts, orderid } = yield* hostsOf(name);
            const ip = Array.flatMap(hosts, (one) => (one.name === cns ? one.addresses : []));
            // A name server without addresses is none.
            if (Array.isReadonlyArrayNonEmpty(ip)) {
              yield* act("domains/delete-cns-ip.json", { "order-id": orderid, cns, ip });
            }
          }),
        },
        release: Effect.fn("ResellerClub.release")(function* (name, tag) {
          const { orderid } = yield* details(name);
          // ResellerClub wants this sign before a tag of two characters.
          yield* act("domains/uk/release.json", { "order-id": orderid, "new-tag": tag.length === 2 ? `#${tag}` : tag });
        }),
        removal: Effect.fn("ResellerClub.removal")(function* (name) {
          const known = yield* details(name);
          if (Option.isSome(endOf(known))) return;
          yield* act("domains/delete.json", { "order-id": known.orderid });
        }),
        restore: Effect.fn("ResellerClub.restore")(function* (name, premium) {
          const known = yield* details(name);
          if (Option.isNone(endOf(known))) return;
          // It neither tells the price beforehand nor can be told of one.
          yield* premium === null
            ? act("domains/restore.json", { "order-id": known.orderid, "invoice-option": "NoInvoice" })
            : Failure.unsupported("ResellerClub does not say what it costs to get a premium name back.");
        }),
        inventory: Effect.map(
          Registrar.everyPage((page) =>
            Effect.map(
              get("domains/search.json", { "no-of-records": mostOrders, "page-no": page }, Page),
              ({ recsindb, ...rows }) => ({
                some: Array.map(sound(Found)(Record.values(rows)), (found) => ({
                  name: found["entity.description"],
                  expiresOn: dayOf(found["orders.endtime"]),
                  isLocked: found["orders.transferlock"] === undefined ? null : isYes(found["orders.transferlock"]),
                  isOver: Option.isSome(endOf({ currentstatus: found["entity.currentstatus"] })),
                })),
                total: recsindb,
              }),
            ),
          ),
          (found) => Array.flatMap(found, ({ isOver, ...holding }) => (isOver ? [] : [holding])),
        ),
        prices: Effect.gen(function* () {
          const charged = yield* account.currency;
          const list = yield* get("products/reseller-cost-price.json", {}, Things);
          return Array.getSomes(
            Array.map(productOf, ([extension, product]) =>
              Option.map(
                Schema.decodeUnknownOption(PricesOfProduct)(list[product]),
                ({ addnewdomain, addtransferdomain, renewdomain, restoredomain }): Registrar.ExtensionCosts => ({
                  extension,
                  register: costOf(addnewdomain?.["1"], charged),
                  transfer: costOf(addtransferdomain?.["1"], charged),
                  renew: costOf(renewdomain?.["1"], charged),
                  restore: costOf(restoredomain?.["1"], charged),
                }),
              ),
            ),
          );
        }),
        suggestions: Effect.fn("ResellerClub.suggestions")(function* (words, extensions, most) {
          // Only these characters are allowed, so letters lose their accents.
          const keyword = pipe(
            // oxlint-disable-next-line eslint/no-restricted-properties -- What is looked for has 500 characters at most.
            String.normalize("NFKD")(words),
            String.replaceAll(/\p{M}/gu, ""),
            String.replaceAll(/[^a-z0-9-]+/gi, " "),
            String.trim,
          );
          if (keyword === "" || Array.isReadonlyArrayEmpty(extensions)) return [];
          const found = yield* get(
            "domains/v5/suggest-names.json",
            {
              keyword,
              "tld-only": Array.map(extensions, String.slice(1)),
              // Names that are only like the words are welcome.
              "exact-match": false,
              adult: false,
            },
            Things,
          );
          return pipe(
            byName(Check)(found),
            Array.filter(
              ([name, { status }]) =>
                status === "available" &&
                Array.some(extensions, (extension) => extension === `.${Registrar.split(name)[1]}`),
            ),
            Array.map(([name]) => name),
            Array.take(most),
          );
        }),
      };
    }),
});
