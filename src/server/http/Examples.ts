/**
 * A value for each schema of the API, as somebody could send or get it. A
 * field gets what its name stands for, or else the first of a few plain values
 * that its schema takes. So an example is never one that would be refused.
 */
import { Array, Option, pipe, Predicate, Record, Schema, SchemaAST, String } from "effect";

import { Settings } from "#domain/Settings";

type Json = Schema.Json;

const id = "0193b2c4-5d6e-7f80-91a2-b3c4d5e6f708";
const another = "0193b2c4-6a1b-7c2d-83e4-f5061728394a";

const letter: Json = { en: { subject: "News of your website", body: "It is faster now." } };

/** What fields stand for, by their names. Where a name has several meanings, what has the field comes before it. */
const meant: Readonly<Record<string, ReadonlyArray<Json>>> = {
  about: [{ en: "Customers pay on a page of Stripe, by card or in any other way that you switch on there." }],
  account: ["example"],
  address: ["192.0.2.10"],
  amount: [18_000],
  area: ["BE", ""],
  "attachment.name": ["error.log"],
  backup: ["kim.2026-12-20_05-10-02.tar"],
  body: ["Every page has taken ten seconds since this morning."],
  brandColor: ["#0a6549"],
  certificate: [Array.join(Array.replicate("0A", 32), ":")],
  code: ["EUR", "407118"],
  column: ["customer"],
  company: ["Lee Consulting"],
  companyEmail: ["billing@example.com"],
  companyName: ["Example Hosting"],
  companyTaxId: ["DE136695976"],
  country: ["DE"],
  currency: ["EUR"],
  cycle: ["monthly"],
  decimals: [2],
  department: [{ en: "Support" }],
  description: ["Web hosting"],
  digest: ["3A7F91C40E5BD28644AF17E9B0C358D16E02B7D9F4138CA5570B2E61C98D4AF3"],
  district: [""],
  domain: ["example.com"],
  draft: [letter],
  drafts: [letter],
  email: ["kim@example.com"],
  endedAt: ["2026-12-20T10:00:00.000Z"],
  endsAt: ["10:00", "2026-12-20T04:00:00.000Z"],
  events: [["checkout.session.completed"]],
  familyName: ["Lee"],
  "field.hint": [{ en: "In the Stripe Dashboard under Developers > API keys. It begins with sk_ or rk_." }],
  "field.input": [{ _tag: "Secret", lines: false }],
  "field.label": [{ en: "Secret key" }],
  "field.name": ["secretKey"],
  format: ["INV-{NUMBER}"],
  gateway: ["banktransfer"],
  givenName: ["Kim"],
  "group.name": ["Resellers"],
  host: ["server1.example.com"],
  hostName: ["server1.example.com"],
  hostname: ["server1.example.com"],
  invoice: ["INV-1024"],
  invoices: [[id, another]],
  isConfirmed: [true],
  isLast: [true],
  // The checksum of this key is wrong, so that nobody takes it for one that has leaked.
  key: ["tax_office", "wsctl_exampleexampleexampleexampleexampleexamplee000000"],
  label: [{ en: "Stripe" }],
  language: ["en"],
  leitwegId: ["04011000-1234512345-06"],
  line: ["Invalidenstraße 116"],
  locality: ["Berlin"],
  mailbox: ["info@example.com", "info"],
  month: ["2026-11"],
  "mailbox.address": ["info@example.com"],
  message: ["Every page has taken ten seconds since this morning."],
  messages: [["InvoiceReminder", "InvoiceOverdue"]],
  minutes: [30],
  name: ["Kim Lee", "stripe"],
  note: [""],
  notes: [""],
  "notifications.before": ["webhookSecret"],
  now: [["ns1.example.org", "ns2.example.org"]],
  number: ["INV-1024", "ABCD2345"],
  organization: ["Lee Consulting"],
  origin: ["@nmnmcc/wsctl-stripe"],
  password: ["correct horse battery staple"],
  phone: ["+4930123456"],
  plugin: ["stripe"],
  postcode: ["10115"],
  promotion: ["SPRING"],
  quotaMegabytes: [1024],
  rate: [19_000],
  reference: ["2026-12-20/0042"],
  registeredOn: ["2025-12-20"],
  secret: ["JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"],
  secrets: [["secretKey", "webhookSecret"]],
  slug: ["web-hosting"],
  sortingCode: [""],
  startedAt: ["2026-12-20T09:00:00.000Z"],
  startsAt: ["09:00", "2026-12-20T02:00:00.000Z"],
  subject: ["The website is slow"],
  tag: ["urgent"],
  target: [["ns1.example.net", "ns2.example.net"]],
  taxId: ["DE136695976", ""],
  tickets: [[id, another]],
  timeZone: ["Europe/Berlin"],
  title: [{ en: "Web hosting" }, "Web hosting"],
  token: ["8zJ0c1Yx5sQvT2mKp7Lh"],
  until: ["2026-12-20"],
  // The example of an event comes again, and what is published takes place once.
  publish: [null],
  usedMegabytes: [312.5],
  value: ["kim@example.com"],
  version: ["0.1.0"],
  website: ["example.com"],
  year: ["2026"],
  // One entry of the plan of the daily work: a task and the record that it is for.
  what: [[`remind~${id}`]],
};

/** The rest, with what is most telling first. */
const plain: ReadonlyArray<Json> = [
  "Web hosting",
  { en: "Web hosting" },
  id,
  "2026-12-20T13:43:49.553Z",
  "2026-12-20",
  "example.com",
  "kim@example.com",
  "https://example.com/",
  "192.0.2.10",
  "192.0.2.0/24",
  "DE",
  "EUR",
  "en",
  "example",
  "12:00",
  "+4930123456",
  "0123456789abcdef0123456789abcdef",
  "123456",
  "1",
  "false",
  1,
  18_000,
  0,
  false,
  true,
  null,
  "",
  {},
  [],
  // The settings with which an installation begins.
  ...Option.toArray(
    Option.flatMap(Schema.decodeOption(Settings)({}), Schema.encodeOption(Schema.toCodecJson(Settings))),
  ),
];

/** What contains itself ends here. */
const deepest = 12;

const takes = (ast: SchemaAST.AST): ((value: Json) => boolean) => {
  const decode = Schema.decodeUnknownOption(Schema.make<Schema.Codec<unknown>>(ast));
  return (value) => Option.isSome(decode(value));
};

/** What one of several is called that have a name together, such as an address among addresses. */
const singular = (name: string): string => String.replace(/(?<=ss|x)es$|s$/, "")(name);

/** The names of the fields that lead to a value, the last first. */
type Names = ReadonlyArray<string>;

const valueFor = (ast: SchemaAST.AST, names: Names): Option.Option<Json> => {
  const isTaken = takes(ast);
  const [name = "", holder = ""] = names;
  return pipe(
    Array.findFirst([...(meant[`${holder}.${name}`] ?? []), ...(meant[name] ?? [])], isTaken),
    Option.orElse(() => Option.filter(composed(ast, names), isTaken)),
    Option.orElse(() => Array.findFirst(plain, isTaken)),
  );
};

/** What consists of other values gets one of each. What may be left out is. */
const composed = (ast: SchemaAST.AST, names: Names): Option.Option<Json> => {
  if (names.length > deepest) return Option.none();
  const sent = ast.encoding === undefined ? ast : SchemaAST.toEncoded(ast);
  const [name = "", ...holders] = names;
  switch (sent._tag) {
    case "Suspend":
      return valueFor(sent.thunk(), names);
    case "Union": {
      // Something shows more than nothing does.
      const types = [
        ...Array.filter(sent.types, Predicate.not(SchemaAST.isNull)),
        ...Array.filter(sent.types, SchemaAST.isNull),
      ];
      return Option.firstSomeOf(Array.map(types, (type) => valueFor(type, names)));
    }
    case "Arrays": {
      const one = [singular(name), ...holders];
      return Option.some(Array.getSomes(Array.map([...sent.elements, ...sent.rest], (part) => valueFor(part, one))));
    }
    case "Objects":
      return Option.map(
        Option.all(
          Array.flatMap(sent.propertySignatures, ({ name: key, type }) => {
            const field = globalThis.String(key);
            return SchemaAST.isOptional(type)
              ? []
              : [Option.map(valueFor(type, [field, ...names]), (value) => [field, value] as const)];
          }),
        ),
        Record.fromEntries,
      );
    case "Literal":
      return Schema.is(Schema.Json)(sent.literal) ? Option.some(sent.literal) : Option.none();
    default:
      return Option.none();
  }
};

export const exampleOf = (schema: Schema.Constraint): Option.Option<Json> =>
  valueFor(Schema.toCodecJson(schema).ast, []);
