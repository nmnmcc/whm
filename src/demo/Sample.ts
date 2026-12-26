/**
 * Fills a fresh installation through its API, as people would, so that there
 * is something to see on every page. What it writes into the database by
 * itself is only that people have confirmed their addresses.
 */
import { Array, Cause, DateTime, Effect, Option, Record, Redacted, Schema, Struct } from "effect";
import { SqlClient } from "effect/sql";

import { ContactDetails, GroupInput, type Introduction, Invitation, Registration } from "#domain/Accounts";
import * as Amount from "#domain/Amount";
import { ApplicationInput } from "#domain/Applications";
import { ArticleTextInput } from "#domain/ArticleTexts";
import { noAction, TicketPlanInput } from "#domain/Automation";
import { BillableInput } from "#domain/Billables";
import { BlockInput, TrustedNetworkInput } from "#domain/Blocks";
import { CalendarEventInput } from "#domain/Calendar";
import * as CalendarDate from "#domain/CalendarDate";
import { CampaignInput } from "#domain/Campaigns";
import { ClockTime } from "#domain/ClockTime";
import { anyCustomer, anyService } from "#domain/Conditions";
import { AnnouncementInput, ArticleCounts, ArticleInput, CategoryInput } from "#domain/Content";
import { CreditNoteInput } from "#domain/Corrections";
import { AccountRequest } from "#domain/Credentials";
import { CreditChange } from "#domain/Credit";
import { CurrencyInput } from "#domain/Currencies";
import { NoteInput } from "#domain/CustomerNotes";
import { NewField } from "#domain/CustomFields";
import { DispatchInput } from "#domain/Dispatches";
import { DownloadInput, pathOf } from "#domain/Downloads";
import { ExportInput } from "#domain/Exports";
import { ExtensionCategoryInput, ExtensionInput } from "#domain/Extensions";
import { TicketBill } from "#domain/Fees";
import { besideFiles } from "#domain/Files";
import { FollowUpInput } from "#domain/FollowUps";
import { NewHook, unconditional } from "#domain/Hooks";
import type { DepartmentId, ProductId, TicketId } from "#domain/Ids";
import { InvoiceInput } from "#domain/Invoices";
import { MailAccountInput } from "#domain/MailAccounts";
import { mailSettings } from "#domain/Markdown";
import { UsagePrices } from "#domain/Metering";
import { AccountInput } from "#domain/Modules";
import { NetworkIssueInput } from "#domain/NetworkIssues";
import { StaffNoteInput } from "#domain/Notes";
import { OptionGroupInput } from "#domain/Options";
import { Placement } from "#domain/Orders";
import { PayoutWish } from "#domain/Payouts";
import { markOf, PictureInput } from "#domain/Pictures";
import { PriceChangeTerms } from "#domain/PriceChanges";
import { ProductGroupInput } from "#domain/ProductGroups";
import { ProductChange, ProductInput, ProductStart } from "#domain/Products";
import { ProjectInput, ProjectMessageInput, TaskListInput, TimeInput } from "#domain/Projects";
import { PromotionInput } from "#domain/Promotions";
import { QuoteInput } from "#domain/Quotes";
import { noTargets, ReplyTimesInput } from "#domain/ReplyTimes";
import { ServerInput } from "#domain/Servers";
import { SettingsChange } from "#domain/Settings";
import { Publication, RulesChange } from "#domain/SettingsVersions";
import { addressIn } from "#domain/Site";
import { ApiKeyInput, Invitations } from "#domain/Staff";
import {
  CannedReplyInput,
  CopiesInput,
  DepartmentInput,
  MailFilterInput,
  OpinionInput,
  ReplyInput,
  StaffReplyInput,
  TicketEdit,
  TicketForGuestInput,
  TicketInput,
  type TicketNumber,
  ticketTag,
} from "#domain/Support";
import { TaxRuleInput } from "#domain/TaxRules";
import { OwnTemplateInput } from "#domain/Templates";
import { TicketRuleInput } from "#domain/TicketRules";
import { TodoInput } from "#domain/Todos";
import type { InEach } from "#domain/Translated";
import { type ExtensionLabel, NewsPlace } from "#domain/Vocabulary";

import * as Bank from "./Bank.ts";
import { type Browser, given, open, password, signIn } from "./Browser.ts";
import * as Drawings from "./Drawings.ts";

export const staffEmail = "ada@example.com";
export const colleagueEmail = "grace@example.com";
export const lena = "lena@example.com";
export const hanako = "hanako@example.com";
export const joao = "joao@example.com";

const message =
  (files: ReadonlyArray<File>) =>
  (input: string): FormData => {
    const form = new FormData();
    form.append("input", input);
    for (const file of files) form.append("files", file);
    return form;
  };
export const written = <A, I>(schema: Schema.Codec<A, I>, value: I, files: ReadonlyArray<File> = []) =>
  given(schema, value).pipe(
    Effect.flatMap(Schema.encodeEffect(besideFiles(schema))),
    Effect.orDie,
    Effect.map(message(files)),
  );

/** What the custom fields of the sample have in common. */
const field = {
  description: {},
  staffOnly: false,
  required: false,
  asked: true,
  onInvoice: false,
  origin: false,
  enabled: true,
};

/** Where people write to by mail. */
const helpAddress = "support@example.com";

/** Mails for the desk, as mail servers hand them over. The sample has no request for them, so others have to take them in. */
const lettersAbout = (ticket: TicketNumber): ReadonlyArray<string> =>
  Array.map(
    [
      ["Thandiwe Nkosi <thandiwe@example.com>", "Moving my site", "Can you move my site from my old provider?"],
      // Jonas got the mail from Lena, and has no part in the ticket.
      [
        "Jonas Schmidt <jonas@example.net>",
        `AW: ${ticketTag(ticket)} Umlaute im Domainnamen`,
        "Und toechter.at bitte!",
      ],
      ["Best prices <offers@example.org>", "[SPAM] More visitors for your site", "Only today!"],
    ] as const,
    ([from, subject, text]) =>
      Array.join(
        [`From: ${from}`, `To: ${helpAddress}`, `Subject: ${subject}`, "Content-Language: en", "", text],
        "\r\n",
      ),
  );

/** What a product has of a trait of its section: that it has it, or how much. */
const has = {};
const gigabytes = (count: number) => ({ en: `${count} GB`, fr: `${count} Go` });
const number = (count: number) => ({ en: `${count}` });

const inEuros = (monthly: number, setupFee = 0) =>
  Array.flatMap(
    [
      ["EUR", 1],
      ["USD", 1.1],
      ["JPY", 1.6],
    ] as const,
    ([currency, rate]) =>
      [
        { currency, cycle: "monthly", price: Math.round(monthly * rate), setupFee: Math.round(setupFee * rate) },
        { currency, cycle: "annually", price: Math.round(monthly * rate * 10), setupFee: 0 },
      ] as const,
  );

const profile = { company: "", phone: null, taxId: "", timeZone: null, marketing: "all" } as const;
export const people = [
  {
    ...profile,
    name: "Lena Schmidt",
    company: "Schmidt & Töchter GmbH",
    phone: "+49 30 901820",
    email: lena,
    language: "de",
    currency: "EUR",
    answers: { origin: Redacted.make("recommendation"), cost_center: Redacted.make("MKT-7") },
    address: {
      country: "DE",
      area: "",
      locality: "Berlin",
      district: "",
      postcode: "10115",
      sortingCode: "",
      lines: ["Invalidenstraße 117"],
    },
  },
  {
    ...profile,
    name: "山田花子",
    email: hanako,
    language: "ja",
    currency: "JPY",
    answers: { origin: Redacted.make("search") },
    address: {
      country: "JP",
      area: "13",
      locality: "",
      district: "",
      postcode: "150-0001",
      sortingCode: "",
      lines: ["渋谷区神宮前1-2-3"],
    },
  },
  {
    ...profile,
    name: "João Souza",
    email: joao,
    language: "pt-BR",
    currency: "USD",
    answers: { origin: Redacted.make("event") },
    address: {
      country: "BR",
      area: "SP",
      locality: "São Paulo",
      district: "Bela Vista",
      postcode: "01310-100",
      sortingCode: "",
      lines: ["Avenida Paulista, 1000"],
    },
  },
] as const satisfies ReadonlyArray<typeof Introduction.Encoded>;

const catalogue = Effect.fn("Sample.catalogue")(function* ({ staff }: Browser) {
  const { catalog, connections, mailTemplates, setup } = staff;
  yield* setup.addCurrency({ payload: yield* given(CurrencyInput, { code: "USD", decimals: 2, rate: 1.1 }) });
  yield* setup.addCurrency({ payload: yield* given(CurrencyInput, { code: "JPY", decimals: 0, rate: 160 }) });
  yield* setup.saveSettings({
    payload: yield* given(Publication, {
      note: "Company, taxes and projects",
      shareOn: ["facebook", "linkedin", "line"],
      companyEmail: "hello@example.com",
      // The example of the tax office, which no company has, as its check digit is wrong.
      companyRegistration: "1234567890123",
      companyTaxId: "T1234567890123",
      companyAddress: {
        country: "JP",
        area: "13",
        locality: "千代田区",
        district: "",
        postcode: "100-0005",
        sortingCode: "",
        lines: ["丸の内1-1-1"],
      },
      affiliates: true,
      commissionToBank: true,
      creditToBank: true,
      creditMinimum: 1000,
      creditLimit: 25_000,
      creditSteps: [2000, 5000, 10_000],
      renewAhead: true,
      customerActions: ["start", "shutdown", "reboot", "reinstall"],
      taxes: true,
      nameservers: ["ns1.example.net", "ns2.example.net"],
      projects: true,
      projectRate: 9000,
      projectsShown: ["tasks", "time", "files", "messages"],
    }),
  });
  yield* setup.saveSettings({
    payload: yield* given(Publication, { note: "Larger files in tickets", attachmentMegabytes: 20 }),
  });
  yield* setup.saveSettings({
    payload: yield* given(Publication, {
      note: "Accounts for the books",
      bookAccounts: {
        receivable: "1130",
        credit: "2150",
        revenue: [
          { rate: 10_000, account: "4110" },
          { rate: 19_000, country: "DE", account: "4120" },
        ],
        untaxed: "4190",
        reverseCharge: "4180",
        tax: "2170",
        money: { banktransfer: "1110", stripe: "1120" },
        elsewhere: "1100",
        noted: "2190",
        fees: "6250",
        grants: "6290",
      },
      datev: { consultant: 29_098, client: 55_003, yearBegins: 4 },
    }),
  });
  yield* setup.draftSettings({ payload: yield* given(SettingsChange, { suspendAfter: 14, terminateAfter: 60 }) });
  yield* setup.draftSafeguards({ payload: yield* given(RulesChange, { passwordLength: 14 }) });
  yield* Effect.forEach(
    [
      { country: "JP", rate: 10_000, name: { en: "Consumption tax", ja: "消費税" } },
      { country: "DE", rate: 19_000, name: { en: "VAT", de: "USt." } },
    ],
    ({ rate, ...rule }) =>
      Effect.flatMap(
        given(TaxRuleInput, { level: 1, area: null, source: { _tag: "Fixed", rate }, ...rule }),
        (payload) => setup.addTaxRule({ payload }),
      ),
  );
  yield* setup.addBlock({
    payload: yield* given(BlockInput, {
      subject: { _tag: "Network", at: "198.51.100.0/24", areas: ["everything"] },
      reason: "Orders with stolen cards, all from here",
      until: null,
    }),
  });
  yield* setup.addBlock({
    payload: yield* given(BlockInput, {
      subject: { _tag: "MailDomain", at: "throwaway.example" },
      reason: "Addresses that last ten minutes",
      until: null,
    }),
  });
  yield* setup.addTrustedNetwork({
    payload: yield* given(TrustedNetworkInput, { network: "203.0.113.0/28", name: "Office" }),
  });
  yield* connections.saveAccount({
    params: { kind: "gateway", name: "banktransfer" },
    payload: yield* given(AccountInput, {
      enabled: true,
      settings: {
        holder: "Aoi Hosting",
        account: "DE02 1203 0000 0000 2020 51",
        bank: "",
        bic: "",
        instructions: {},
      },
    }),
  });
  yield* staff.planning.addTodo({
    payload: yield* given(TodoInput, {
      title: "Renew the contract with the data centre",
      text: "The prices for power go up in spring.",
      dueOn: null,
      assigneeId: null,
      about: null,
      steps: [],
    }),
  });
  const meetsOn = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
  yield* staff.planning.addTodo({
    payload: yield* given(TodoInput, {
      title: "Order two disks for the storage server",
      text: "",
      dueOn: meetsOn,
      assigneeId: null,
      about: null,
      steps: [
        { title: "Ask the supplier for a price" },
        { title: "Order both" },
        { title: "Find a time with the data centre" },
      ],
    }),
  });
  yield* staff.planning.addEvent({
    payload: yield* given(CalendarEventInput, {
      title: "Team meeting",
      text: "What went wrong, and what comes next week.",
      startsOn: meetsOn,
      endsOn: meetsOn,
      startsAt: "10:00",
      endsAt: "10:45",
      repeats: "weekly",
      until: null,
      serverId: null,
      publish: null,
    }),
  });
  yield* staff.planning.addNote({
    payload: yield* given(StaffNoteInput, {
      title: "Holidays",
      text: `Only one of us is there. Whatever can wait is looked at after them.

| Who | When |
| --- | --- |
| Ada | mornings |
| Grace | afternoons |

- [x] Automatic reply for the holidays
- [ ] Access to the panels for Grace
- [ ] Ask the data centre who is there`,
      reader: { _tag: "Everyone" },
      readersChange: true,
      pinned: true,
      about: null,
    }),
  });
  yield* Effect.forEach(
    [
      {
        name: "Orders and tickets",
        enabled: true,
        events: ["OrderPlaced", "TicketOpened"],
        destination: { _tag: "Mail", to: ["office@example.com"] },
      },
      {
        name: "Bookkeeping",
        // Its address is only an example, which nobody shall be asked for.
        enabled: false,
        events: ["InvoiceIssued", "InvoicePaid", "PaymentRefunded"],
        destination: { _tag: "Program", url: "https://books.example/wsctl" },
      },
    ] as const,
    (hook) =>
      Effect.flatMap(
        given(NewHook, { conditions: unconditional, withContact: false, language: "en", ...hook }),
        (payload) => staff.hooks.add({ payload }),
      ),
  );
  // It is still tried on a computer of the office, so nobody is asked whether it is there.
  yield* staff.applications.add({
    payload: yield* given(ApplicationInput, {
      name: "Community",
      address: "https://community.example/",
      returnAddresses: ["http://localhost:4000/session/callback"],
    }),
  });
  // With it, the website says what everything costs.
  yield* staff.staffSignIn.addKey({
    payload: yield* given(ApiKeyInput, {
      description: "Prices on the website",
      permissions: ["catalog"],
      networks: ["203.0.113.20"],
      days: 365,
    }),
  });
  // Hosting is on the one, and machines run on the other.
  const place = {
    port: null,
    verified: true,
    disabled: false,
    location: "Tokyo",
    secret: Redacted.make("not a token"),
  } as const;
  yield* setup.addServer({
    payload: yield* given(ServerInput, {
      ...place,
      name: "Tokyo 1",
      hostname: "tokyo1.example.net",
      ip: "203.0.113.10",
      username: "root",
      nameservers: ["ns1.example.net", "ns2.example.net"],
      maxAccounts: 200,
      groupName: "shared",
      monthlyCost: 12_000,
      publicName: "Tokyo 1",
      checks: ["web", "mail", "ftp"],
      statusUrl: "https://tokyo1.example.net/status.json",
      module: "cpanel",
    }),
  });
  yield* setup.addServer({
    payload: yield* given(ServerInput, {
      ...place,
      name: "Osaka 1",
      hostname: "osaka1.example.net",
      ip: "203.0.113.11",
      username: "root@pam!billing",
      nameservers: [],
      maxAccounts: 80,
      groupName: "vps",
      monthlyCost: 9000,
      publicName: "Osaka 1",
      checks: ["web"],
      statusUrl: null,
      module: "proxmox",
    }),
  });
  // It waits until somebody signs in at Google, which nobody does here.
  yield* setup.addMailAccount({
    payload: yield* given(MailAccountInput, {
      address: "hello@example.com",
      service: { _tag: "Google", clientId: "aoi-hosting.apps.googleusercontent.com" },
      departmentId: null,
      sends: false,
      secretEndsOn: null,
      secret: Redacted.make("not a secret"),
    }),
  });
  yield* mailTemplates.add({
    payload: yield* given(OwnTemplateInput, {
      name: "Move to another server",
      topic: "Service",
      drafts: {
        en: {
          subject: "{{product}}{{#domain}} for {{domain}}{{/domain}} moves to a faster server",
          body: "{{greeting}}\n\nOn Sunday night we move your service to a faster server. It may be out of reach for a few minutes. You do not have to do anything.\n\n{{signature}}",
        },
        de: {
          subject: "{{product}}{{#domain}} für {{domain}}{{/domain}} zieht auf einen schnelleren Server um",
          body: "{{greeting}}\n\nin der Nacht auf Montag ziehen wir Ihren Dienst auf einen schnelleren Server um. Er kann einige Minuten lang nicht erreichbar sein. Sie müssen nichts tun.\n\n{{signature}}",
        },
      },
    }),
  });
  yield* mailTemplates.add({
    payload: yield* given(OwnTemplateInput, {
      name: "What you have with us",
      topic: "Customer",
      drafts: {
        en: {
          subject: "What you have with us",
          body: "{{greeting}}\n\nThese services are running for you:\n\n{{#services}}\n- {{product}}{{#domain}} for {{domain}}{{/domain}}\n{{/services}}\n\n{{#domains}}\n- {{domain}}, registered until {{expiresOn}}\n{{/domains}}\n\nStill to be paid: {{unpaid}}\n\n{{signature}}",
        },
      },
    }),
  });

  /** Makes a section. What its products are compared by comes once they are there. */
  const addSection = Effect.fnUntraced(function* (section: Omit<typeof ProductGroupInput.Encoded, "traits">) {
    const id = yield* catalog.addGroup({ payload: yield* given(ProductGroupInput, { ...section, traits: [] }) });
    return {
      id,
      /** Each row says how much every product has of something, in the order of the products. */
      compare: Effect.fnUntraced(function* (
        products: ReadonlyArray<ProductId>,
        rows: ReadonlyArray<{ readonly name: InEach<string>; readonly had: ReadonlyArray<InEach<string> | null> }>,
      ) {
        const traits = Array.map(rows, ({ had, name }) => ({
          id: null,
          name,
          measure: null,
          values: Record.fromEntries(
            Array.getSomes(
              Array.zipWith(products, had, (product, value) =>
                Option.map(Option.fromNullOr(value), (text) => [product, text] as const),
              ),
            ),
          ),
        }));
        yield* catalog.editGroup({
          params: { id },
          payload: yield* given(ProductGroupInput, { ...section, traits }),
        });
      }),
    };
  });
  const usual = { headline: {}, hidden: false } as const;
  const storageName = {
    en: "Storage",
    de: "Speicher",
    fr: "Stockage",
    ja: "ストレージ",
    "pt-BR": "Armazenamento",
    "zh-Hans": "存储空间",
    "zh-Hant": "儲存空間",
  };
  const hosting = yield* addSection({
    ...usual,
    name: { en: "Web hosting", de: "Webhosting", ja: "レンタルサーバー", "zh-Hans": "虚拟主机" },
    slug: "web-hosting",
    headline: { en: "Your site, up in a minute.", de: "Ihre Website, in einer Minute online." },
  });
  const machines = yield* addSection({
    ...usual,
    name: { en: "Virtual servers", de: "Virtuelle Server", ja: "VPS" },
    slug: "virtual-servers",
    headline: { en: "Root access, and nobody else on your cores." },
  });
  const help = yield* addSection({
    ...usual,
    name: { en: "Help from us", de: "Hilfe von uns", ja: "作業の代行" },
    slug: "help",
  });
  const product = {
    delivery: { _tag: "Staff" },
    suspendsParent: false,
    quantities: "one",
    setup: "payment",
    requireDomain: false,
    temporaryUnder: null,
    taxable: true,
    status: "listed",
    welcomeTemplateId: null,
    termDays: null,
    farewellTemplateId: null,
    upgrades: [],
    addons: [],
    parents: [],
    optionGroups: [],
    stock: null,
  } as const;
  const recurring = {
    _tag: "Recurring",
    billingDay: null,
    chargeNextDays: 0,
    periods: null,
    renewAhead: null,
  } as const;
  const business = yield* catalog.addProduct({
    payload: yield* given(ProductInput, {
      ...product,
      place: { groupId: hosting.id, slug: "business" },
      name: { en: "Business", ja: "ビジネス" },
      description: {
        en: "For companies with more than one site",
        de: "Für Unternehmen mit mehreren Websites",
        ja: "複数のサイトを持つ会社に",
      },
      kind: "hosting",
      requireDomain: true,
      payment: { ...recurring, prices: inEuros(1200) },
    }),
  });
  const starter = yield* catalog.addProduct({
    payload: yield* given(ProductInput, {
      ...product,
      place: { groupId: hosting.id, slug: "starter" },
      name: { en: "Starter", ja: "スターター" },
      description: {
        en: "For one site that simply runs",
        de: "Für eine Website, die einfach läuft",
        ja: "はじめてのサイトや小さなお店に",
      },
      kind: "hosting",
      requireDomain: true,
      payment: { ...recurring, prices: inEuros(500, 900) },
      upgrades: [{ id: business, by: "customer" }],
    }),
  });
  const trial = yield* catalog.addProduct({
    payload: yield* given(ProductInput, {
      ...product,
      place: { groupId: hosting.id, slug: "trial" },
      name: { en: "Trial", de: "Testphase", ja: "お試し" },
      description: {
        en: "Starter for 14 days, without charge",
        de: "Starter für 14 Tage, kostenlos",
        ja: "スターターを 14 日間無料で",
      },
      kind: "hosting",
      temporaryUnder: "tokyo1.example.net",
      payment: { _tag: "Free" },
      termDays: 14,
      upgrades: [{ id: starter, by: "customer" }],
    }),
  });
  yield* catalog.arrangeProducts({ payload: [trial, starter, business] });
  yield* hosting.compare(
    [trial, starter, business],
    [
      { name: storageName, had: [gigabytes(10), gigabytes(10), gigabytes(50)] },
      {
        name: {
          en: "Websites",
          fr: "Sites web",
          ja: "ウェブサイト",
          "pt-BR": "Sites",
          "zh-Hans": "网站",
          "zh-Hant": "網站",
        },
        had: [number(1), number(1), number(10)],
      },
      {
        name: {
          en: "Mail accounts",
          de: "E-Mail-Konten",
          fr: "Comptes de messagerie",
          ja: "メールアカウント",
          "pt-BR": "Contas de e-mail",
          "zh-Hans": "邮箱账户",
          "zh-Hant": "郵件帳戶",
        },
        had: [number(3), number(3), number(20)],
      },
      {
        name: {
          en: "TLS certificate",
          de: "TLS-Zertifikat",
          fr: "Certificat TLS",
          ja: "TLS 証明書",
          "pt-BR": "Certificado TLS",
          "zh-Hans": "TLS 证书",
          "zh-Hant": "TLS 憑證",
        },
        had: [has, has, has],
      },
      {
        name: {
          en: "Daily backups",
          de: "Tägliche Sicherungen",
          fr: "Sauvegardes quotidiennes",
          ja: "毎日のバックアップ",
          "pt-BR": "Backups diários",
          "zh-Hans": "每日备份",
          "zh-Hant": "每日備份",
        },
        had: [null, null, has],
      },
    ],
  );
  // What the plan holds costs nothing more.
  yield* catalog.setUsagePrices({
    params: { id: starter },
    payload: yield* given(UsagePrices, {
      disk: { included: 10_000, scheme: "graduated", steps: [{ from: 0, prices: { EUR: 100_000 } }] },
      traffic: null,
    }),
  });
  yield* catalog.saveProductDraft({
    params: { id: business },
    payload: yield* given(ProductChange, {
      description: {
        en: "For companies with more than one site, with backups of every hour",
        de: "Für Unternehmen mit mehreren Websites, mit Sicherungen zu jeder Stunde",
        ja: "複数のサイトを持つ会社に。1 時間ごとのバックアップ付き",
      },
      payment: { ...recurring, prices: inEuros(1500) },
    }),
  });
  const shop = yield* catalog.startProduct({
    payload: yield* given(ProductStart, {
      name: { en: "Shop", ja: "ショップ" },
      place: { _tag: "Group", id: hosting.id },
      kind: "hosting",
      plan: null,
      price: 2400,
      cycle: "monthly",
      status: "draft",
    }),
  });
  const withHosting = Array.map([starter, business], (id) => ({ id, atOrder: true }));
  const migration = yield* catalog.addProduct({
    payload: yield* given(ProductInput, {
      ...product,
      place: { groupId: help.id, slug: "site-migration" },
      name: { en: "Site migration", de: "Umzug Ihrer Website" },
      description: { en: "We move your site from another provider to us." },
      kind: "other",
      parents: withHosting,
      payment: { _tag: "Onetime", prices: [{ currency: "EUR", cycle: "onetime", price: 4900, setupFee: 0 }] },
      stock: 3,
    }),
  });
  const machine = yield* catalog.addProduct({
    payload: yield* given(ProductInput, {
      ...product,
      place: { groupId: machines.id, slug: "vps-s" },
      name: { en: "VPS S" },
      description: { en: "For applications of your own", de: "Für eigene Anwendungen", ja: "独自のアプリケーションに" },
      kind: "server",
      delivery: {
        _tag: "Account",
        plan: {
          name: "proxmox",
          settings: {
            node: "pve1",
            guest: "qemu",
            template: "",
            clone: 9013,
            cores: 2,
            memoryMegabytes: 4096,
            diskGigabytes: null,
            storage: "local-zfs",
            bridge: "",
            cloudInit: true,
            start: true,
          },
        },
        serverGroup: "vps",
      },
      quantities: "several",
      requireDomain: true,
      payment: { ...recurring, prices: inEuros(900) },
    }),
  });
  yield* machines.compare(
    [machine],
    [
      {
        name: {
          en: "Cores",
          de: "Kerne",
          fr: "Cœurs",
          ja: "コア数",
          "pt-BR": "Núcleos",
          "zh-Hans": "核心数",
          "zh-Hant": "核心數",
        },
        had: [number(2)],
      },
      {
        name: {
          en: "Memory",
          de: "Arbeitsspeicher",
          fr: "Mémoire",
          ja: "メモリ",
          "pt-BR": "Memória",
          "zh-Hans": "内存",
          "zh-Hant": "記憶體",
        },
        had: [gigabytes(4)],
      },
      { name: storageName, had: [gigabytes(80)] },
    ],
  );
  yield* catalog.addOptionGroup({
    payload: yield* given(OptionGroupInput, {
      name: { en: "Server options", de: "Serveroptionen" },
      description: {},
      products: [machine],
      options: [
        {
          id: null,
          kind: "select",
          name: { en: "Operating system", de: "Betriebssystem", ja: "OS" },
          moduleKey: "clone",
          hidden: false,
          values: [
            { id: null, name: { en: "Debian 13" }, moduleValue: "9013", hidden: false, prices: [] },
            { id: null, name: { en: "Ubuntu 24.04" }, moduleValue: "9024", hidden: false, prices: [] },
            {
              id: null,
              name: { en: "Windows Server" },
              moduleValue: "9022",
              hidden: false,
              prices: inEuros(1500),
            },
          ],
        },
        {
          id: null,
          kind: "toggle",
          name: { en: "Snapshots", de: "Schnappschüsse" },
          moduleKey: "",
          moduleValue: "",
          hidden: false,
          prices: inEuros(200),
        },
        {
          id: null,
          kind: "quantity",
          name: { en: "More IPv4 addresses", de: "Weitere IPv4-Adressen" },
          moduleKey: "",
          hidden: false,
          minimum: 0,
          maximum: 8,
          step: 1,
          unit: {},
          onlyMore: false,
          prices: inEuros(150),
        },
      ],
    }),
  });
  const extra = {
    ...product,
    place: null,
    kind: "other",
    parents: withHosting,
  } as const;
  yield* catalog.addProduct({
    payload: yield* given(ProductInput, {
      ...extra,
      name: { en: "Hourly backups", de: "Stündliche Sicherungen" },
      description: { en: "Kept for 30 days.", de: "30 Tage aufbewahrt" },
      delivery: { _tag: "Feature", feature: { key: "feature.backup", value: "1" } },
      payment: { ...recurring, prices: inEuros(300) },
    }),
  });
  const storage = yield* catalog.addProduct({
    payload: yield* given(ProductInput, {
      ...extra,
      name: { en: "More storage, 10 GB", de: "10 GB mehr Speicher" },
      description: {},
      quantities: "scaling",
      payment: { ...recurring, prices: inEuros(100) },
    }),
  });
  const everywhere = yield* catalog.addExtensionCategory({
    payload: yield* given(ExtensionCategoryInput, {
      name: {
        en: "For everyone",
        de: "Für alle",
        fr: "Pour tous",
        ja: "誰でも使える",
        "pt-BR": "Para todos",
        "zh-Hans": "通用",
        "zh-Hant": "通用",
      },
      extensions: [],
    }),
  });
  const countries = yield* catalog.addExtensionCategory({
    payload: yield* given(ExtensionCategoryInput, {
      name: {
        en: "Countries",
        de: "Länder",
        fr: "Pays",
        ja: "国",
        "pt-BR": "Países",
        "zh-Hans": "国家和地区",
        "zh-Hant": "國家和地區",
      },
      extensions: [],
    }),
  });
  const labels: Readonly<Record<string, ExtensionLabel>> = { com: "hot", org: "sale" };
  yield* Effect.forEach(["com", "de", "jp", "org"], (extension, index) =>
    Effect.flatMap(
      given(ExtensionInput, {
        extension,
        registrar: null,
        // Until a registrar says what it asks.
        cost: 600 + index * 200,
        authCodeRequired: true,
        acceptanceRequired: false,
        label: labels[extension] ?? null,
        categories: [extension.length === 2 ? countries : everywhere],
        graceDays: null,
        redemptionDays: null,
        renewDaysBefore: null,
        // Some registries hold back names of one and two characters.
        shortest: extension === "org" ? 3 : 1,
        longest: 63,
        lookup: null,
        fees: Array.map(["EUR", "USD", "JPY"], (currency) => ({
          currency,
          groupId: null,
          idProtection: extension === "jp" ? null : 300,
          records: null,
          forwards: null,
          grace: null,
          redemption: 8000,
        })),
        prices: Array.flatMap([1, 2, 5], (years) =>
          Array.map(["EUR", "USD", "JPY"], (currency) => {
            const price = (1000 + index * 300) * years;
            return {
              currency,
              groupId: null,
              years,
              register: price,
              transfer: years === 1 ? price : null,
              renew: price,
            };
          }),
        ),
      }),
      (payload) => catalog.addExtension({ payload }),
    ),
  );
  const promotion = {
    recurring: false,
    renewals: null,
    cycles: [],
    products: [],
    domains: null,
    startsOn: null,
    endsOn: null,
    maxUses: null,
    oncePerCustomer: true,
    newCustomersOnly: false,
    notes: "",
  };
  const today = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
  const promotions: ReadonlyArray<typeof PromotionInput.Encoded> = [
    {
      ...promotion,
      code: "TRANSFER",
      discount: { _tag: "Percent", rate: 50_000 },
      domains: { extensions: [], kinds: ["transfer"], years: [] },
    },
    { ...promotion, code: "WELCOME", discount: { _tag: "Percent", rate: 10_000 }, maxUses: 100 },
    {
      ...promotion,
      code: "BUSINESS",
      discount: { _tag: "Fixed", amounts: { EUR: 200, USD: 220, JPY: 340 } },
      recurring: true,
      renewals: 3,
      products: [business],
      startsOn: CalendarDate.addDays(today, 7),
      endsOn: CalendarDate.addDays(today, 21),
      maxUses: 50,
      notes: "Grace is in charge.",
    },
  ];
  yield* Effect.forEach(promotions, (one) =>
    Effect.flatMap(given(PromotionInput, one), (payload) => catalog.addPromotion({ payload })),
  );
  return { machine, migration, starter, storage, shop };
});

/** What customers are asked besides their name and address. */
const questions = Effect.fn("Sample.questions")(function* ({ staff: { fields } }: Browser) {
  yield* fields.addField({
    payload: yield* given(NewField, {
      ...field,
      owner: { _tag: "Customers" },
      key: "origin",
      name: {
        en: "How did you find us?",
        "zh-Hans": "您是如何了解到我们的？",
        "zh-Hant": "您是如何得知我們的？",
        ja: "当社をどこでお知りになりましたか",
        de: "Wie sind Sie auf uns aufmerksam geworden?",
        fr: "Comment nous avez-vous connus ?",
        "pt-BR": "Como você nos conheceu?",
      },
      shape: {
        _tag: "Choice",
        choices: [
          {
            value: "recommendation",
            text: {
              en: "Somebody recommended you",
              "zh-Hans": "他人推荐",
              "zh-Hant": "他人推薦",
              ja: "知人の紹介",
              de: "Durch eine Empfehlung",
              fr: "Sur recommandation",
              "pt-BR": "Por indicação",
            },
          },
          {
            value: "search",
            text: {
              en: "In a search engine",
              "zh-Hans": "搜索引擎",
              "zh-Hant": "搜尋引擎",
              ja: "検索エンジン",
              de: "Über eine Suchmaschine",
              fr: "Par un moteur de recherche",
              "pt-BR": "Em um buscador",
            },
          },
          {
            value: "event",
            text: {
              en: "At an event",
              "zh-Hans": "活动现场",
              "zh-Hant": "活動現場",
              ja: "イベント",
              de: "Auf einer Veranstaltung",
              fr: "Lors d’un événement",
              "pt-BR": "Em um evento",
            },
          },
        ],
      },
      origin: true,
    }),
  });
  yield* fields.addField({
    payload: yield* given(NewField, {
      ...field,
      owner: { _tag: "Customers" },
      key: "cost_center",
      name: {
        en: "Cost center",
        "zh-Hans": "成本中心",
        "zh-Hant": "成本中心",
        ja: "コストセンター",
        de: "Kostenstelle",
        fr: "Centre de coûts",
        "pt-BR": "Centro de custo",
      },
      shape: { _tag: "Line", most: 20, pattern: "[A-Z]{3}-[0-9]+" },
      onInvoice: true,
    }),
  });
});

/** The file to which the article about mail programs has a link. */
const settingsSheet = new File(
  [
    "Username: your whole mail address\nIncoming: the server of your website, port 993, SSL/TLS\nOutgoing: the same server, port 465, SSL/TLS\n",
  ],
  "mail-settings.txt",
  { type: "text/plain" },
);

/** What the help says besides the articles that show more, with how often it was read. */
const articles = [
  {
    category: "basics",
    views: 341,
    tags: ["domains"],
    title: { en: "How to move a domain to us", de: "So ziehen Sie mit einer Domain zu uns um" },
    body: {
      en: "Ask your registrar for the code of the domain, and enter it in our shop under **Domains**. Your site stays reachable.",
      de: "Lassen Sie sich von Ihrem Registrar den Code der Domain geben, und tragen Sie ihn in unserem Shop unter **Domains** ein. Ihre Website bleibt erreichbar.",
    },
  },
  {
    category: "basics",
    views: 187,
    tags: ["certificates"],
    title: { en: "How to get a certificate", de: "So bekommen Sie ein Zertifikat" },
    body: {
      en: "You do not have to do anything. Each site gets one within an hour after its domain points to us.",
      de: "Sie müssen nichts tun. Jede Website bekommt eines, spätestens eine Stunde nachdem ihre Domain zu uns zeigt.",
    },
  },
  {
    category: "basics",
    views: 96,
    tags: ["backups"],
    title: { en: "How to get back an earlier version", de: "So holen Sie eine frühere Fassung zurück" },
    body: {
      en: "We keep each of the last 30 days. Choose one in the panel under **Backups**, or write to us.",
      de: "Wir bewahren jeden der letzten 30 Tage auf. Wählen Sie einen im Panel unter **Backups**, oder schreiben Sie uns.",
    },
  },
  {
    category: "basics",
    views: 152,
    tags: ["payment"],
    title: { en: "How to pay by bank transfer", de: "So zahlen Sie per Überweisung" },
    body: {
      en: "Choose **Bank transfer** at the invoice, and give its number as the reference.",
      de: "Wählen Sie bei der Rechnung **Überweisung**, und geben Sie ihre Nummer als Verwendungszweck an.",
    },
  },
  {
    category: "programs",
    views: 263,
    tags: ["mail", "phone"],
    title: { en: "How to read your mail on a phone", de: "So lesen Sie Ihre E-Mails am Telefon" },
    body: {
      en: "Add an account in the mail app, with your address and the password of the mailbox. The app finds the rest.",
      de: "Legen Sie in der Mail-App ein Konto mit Ihrer Adresse und dem Passwort des Postfachs an. Den Rest findet die App.",
    },
  },
  {
    category: "mail",
    views: 118,
    tags: ["mail"],
    title: { en: "How to make another mailbox", de: "So legen Sie ein weiteres Postfach an" },
    body: {
      en: "Open the service, and add a mailbox there. It works at once.",
      de: "Öffnen Sie den Dienst, und legen Sie dort ein Postfach an. Es funktioniert sofort.",
    },
  },
  {
    category: "mail",
    views: 74,
    tags: ["mail"],
    title: { en: "How to pass mail on to another address", de: "So leiten Sie E-Mails an eine andere Adresse weiter" },
    body: {
      en: "Add a forwarder in the panel. The mailbox keeps a copy if you want it to.",
      de: "Legen Sie im Panel eine Weiterleitung an. Auf Wunsch bleibt eine Kopie im Postfach.",
    },
  },
  {
    category: "mail",
    views: 131,
    tags: ["mail", "spam"],
    title: { en: "What to do about unwanted mail", de: "Was gegen unerwünschte E-Mails hilft" },
    body: {
      en: "Mark it as spam in your mail program. The filter learns from it.",
      de: "Markieren Sie sie im E-Mail-Programm als Spam. Der Filter lernt daraus.",
    },
  },
] as const;

const publications = Effect.fn("Sample.publications")(function* (baseUrl: string, { staff }: Browser, shop: ProductId) {
  const { desk, setup, staffContent } = staff;
  /** Adds a picture, and answers what shows it in a text. */
  const drawn = Effect.fnUntraced(function* (file: File, name: string) {
    const payload = new FormData();
    payload.append("files", file);
    const [id] = yield* staffContent.addPictures({ payload });
    if (id === undefined) return "";
    yield* staffContent.editPicture({ params: { id }, payload: yield* given(PictureInput, { name }) });
    return markOf({ id, name });
  });
  yield* drawn(Drawings.fewRacks, "Our two racks in Tokyo");
  const racks = yield* drawn(Drawings.racks, "Four racks in Osaka");
  const way = yield* drawn(Drawings.way, "From the registrar to the name servers, and from there to the server");
  yield* Effect.forEach(
    [
      {
        title: {
          en: "Backups kept for 30 days",
          de: "Sicherungen für 30 Tage",
          ja: "バックアップの保存期間を 30 日に延長",
        },
        body: {
          en: "Every backup now stays for 30 days instead of 14.\n\nThe price stays the same.",
          de: "Jede Sicherung bleibt jetzt 30 statt 14 Tage erhalten.\n\nDer Preis bleibt gleich.",
          ja: "バックアップの保存期間が 14 日から 30 日になりました。\n\n料金は変わりません。",
        },
        publishedAt: DateTime.makeUnsafe("2025-11-04T09:00:00Z"),
      },
      {
        title: { en: "Support on holidays", de: "Support an den Feiertagen", ja: "年末年始のサポート" },
        body: {
          en: "From 29 December to 3 January we answer outages only.\n\nThe servers are watched all the time.",
          de: "Vom 29. Dezember bis zum 3. Januar beantworten wir nur Störungen.\n\nDie Server werden durchgehend überwacht.",
          ja: "12 月 29 日から 1 月 3 日までは、障害に関するお問い合わせのみ受け付けます。\n\nサーバーの監視は休まず続けます。",
        },
        publishedAt: DateTime.makeUnsafe("2025-12-15T09:00:00Z"),
      },
      {
        title: { en: "A second data centre", de: "Ein zweites Rechenzentrum", ja: "新しいデータセンターのお知らせ" },
        body: {
          en: `From today, new servers can also be placed in Osaka.\n\n${racks}\n\nNothing changes for yours.`,
          de: `Ab heute können neue Server auch in Osaka stehen.\n\n${racks}\n\nFür bestehende Server ändert sich nichts.`,
          ja: `本日より、新しいサーバーを大阪にも設置できます。\n\n${racks}\n\nご利用中のサーバーに変更はありません。`,
        },
        publishedAt: DateTime.makeUnsafe("2026-01-12T09:00:00Z"),
      },
    ],
    (news) =>
      Effect.flatMap(
        given(AnnouncementInput, { readers: "everyone", places: NewsPlace.literals, subject: null, ...news }),
        (payload) => staffContent.addAnnouncement({ payload }),
      ),
  );
  const basics = yield* staffContent.addCategory({
    payload: yield* given(CategoryInput, {
      parentId: null,
      name: { en: "First steps", de: "Erste Schritte" },
      readers: "everyone",
      position: 1,
    }),
  });
  const pointing = yield* staffContent.addArticle({
    payload: yield* given(ArticleInput, {
      categoryId: basics,
      readers: "everyone",
      publishedAt: DateTime.makeUnsafe("2026-01-12T09:00:00Z"),
      position: 0,
      tags: ["domains", "mail"],
      title: { en: "How to point a domain to us", de: "So leiten Sie eine Domain zu uns" },
      body: {
        en: "Sign in at your registrar, and open the settings of the domain.\n\nEnter our two name servers there.\n\nIt can take a day until everyone sees the change.",
        de: "Melden Sie sich bei Ihrem Registrar an, und öffnen Sie die Einstellungen der Domain.\n\nTragen Sie dort unsere beiden Nameserver ein.\n\nEs kann einen Tag dauern, bis alle die Änderung sehen.",
      },
    }),
  });
  // Since then the original says more than its translation.
  yield* staffContent.writeArticle({
    params: { id: pointing, language: "en" },
    payload: yield* given(ArticleTextInput, {
      title: "How to point a domain to us",
      body: `Sign in at your registrar, and open the settings of the domain.\n\nEnter our two name servers there. You find them at your service, under **Domain**.\n\n${way}\n\nIt can take a day until everyone sees the change.`,
    }),
  });
  yield* staffContent.publishArticle({ params: { id: pointing } });
  yield* staffContent.addArticle({
    payload: yield* given(ArticleInput, {
      categoryId: basics,
      readers: "everyone",
      publishedAt: null,
      position: 9,
      tags: ["domains"],
      title: { en: "Which letters a domain can have" },
      body: {
        en: "Most extensions take more than the letters a to z.\n\n## Mail\n\nSome old mail programs do not know such addresses. Take a second domain without them for your mail.",
      },
    }),
  });
  const mail = yield* staffContent.addCategory({
    payload: yield* given(CategoryInput, {
      parentId: null,
      name: { en: "Mail", de: "E-Mail", ja: "メール" },
      readers: "everyone",
      position: 2,
    }),
  });
  const programs = yield* staffContent.addCategory({
    payload: yield* given(CategoryInput, {
      parentId: mail,
      name: { en: "Mail programs", de: "E-Mail-Programme", ja: "メールソフト" },
      readers: "everyone",
      position: 0,
    }),
  });
  const sheet = yield* staffContent.addDownload({
    payload: yield* written(
      DownloadInput,
      {
        categoryId: programs,
        title: { en: "Mail settings on one page", de: "E-Mail-Einstellungen auf einer Seite" },
        body: { en: "To print, or to pass on to whoever sets up the computer." },
        access: { _tag: "Everyone" },
        position: 0,
        url: null,
      },
      [settingsSheet],
    ),
  });
  const address = addressIn({ url: baseUrl }, pathOf(sheet));
  const reading = yield* staffContent.addArticle({
    payload: yield* given(ArticleInput, {
      categoryId: programs,
      readers: "everyone",
      publishedAt: DateTime.makeUnsafe("2026-01-12T09:00:00Z"),
      position: 0,
      tags: ["mail", "computer"],
      title: { en: "How to read your mail on a computer", de: "So lesen Sie Ihre E-Mails am Computer" },
      body: {
        en: `Every mail program can read your mailbox. Choose **IMAP**, and enter these values:\n\n## Servers\n\n${mailSettings}\n\n## Thunderbird\n\n1. Open **Settings**, then **Account Settings**.\n2. Choose **Add Mail Account** under **Account Actions**.\n3. Enter your name, the address and the password of the mailbox.\n4. Compare what the program has found with the values above.\n\n## Outlook\n\nChoose **Advanced options** when you add the account, and then **IMAP**. Enter the values above.\n\n## If it does not work\n\n- The password is refused: set a new one at the service. It works at once.\n- The certificate does not fit: enter the server from above, and not your domain.\n- Mails come in and do not go out: compare the outgoing port.\n\nThere is also [a page to print](${address}).`,
        de: `Jedes E-Mail-Programm kann Ihr Postfach lesen. Wählen Sie **IMAP**, und geben Sie diese Werte ein:\n\n## Server\n\n${mailSettings}\n\n## Thunderbird\n\n1. Öffnen Sie **Einstellungen**, dann **Konten-Einstellungen**.\n2. Wählen Sie unter **Konten-Aktionen** den Eintrag **E-Mail-Konto hinzufügen**.\n3. Geben Sie Ihren Namen, die Adresse und das Passwort des Postfachs ein.\n4. Vergleichen Sie, was das Programm gefunden hat, mit den Werten oben.\n\n## Outlook\n\nWählen Sie beim Hinzufügen des Kontos **Erweiterte Optionen** und dann **IMAP**. Geben Sie die Werte von oben ein.\n\n## Wenn es nicht funktioniert\n\n- Das Passwort wird abgelehnt: Legen Sie beim Dienst ein neues fest. Es gilt sofort.\n- Das Zertifikat passt nicht: Geben Sie den Server von oben ein, nicht Ihre Domain.\n- E-Mails kommen an, gehen aber nicht hinaus: Vergleichen Sie den Port für den Ausgang.\n\nEs gibt auch [eine Seite zum Ausdrucken](${address}).`,
      },
    }),
  });
  yield* staffContent.setArticleCounts({
    params: { id: reading },
    payload: yield* given(ArticleCounts, { views: 214, useful: 38, useless: 4 }),
  });
  yield* Effect.forEach(articles, ({ category, views, ...article }, index) =>
    Effect.gen(function* () {
      const id = yield* staffContent.addArticle({
        payload: yield* given(ArticleInput, {
          ...article,
          categoryId: { basics, mail, programs }[category],
          readers: "everyone",
          publishedAt: DateTime.makeUnsafe("2026-01-12T09:00:00Z"),
          position: index + 1,
        }),
      });
      yield* staffContent.setArticleCounts({
        params: { id },
        payload: yield* given(ArticleCounts, { views, useful: Math.floor(views / 6), useless: Math.floor(views / 40) }),
      });
    }),
  );
  yield* staffContent.addDownload({
    payload: yield* written(DownloadInput, {
      categoryId: mail,
      title: { en: "A free mail program", de: "Ein kostenloses E-Mail-Programm" },
      body: { en: "Thunderbird runs on Windows, macOS and Linux." },
      access: { _tag: "Everyone" },
      position: 0,
      url: "https://www.thunderbird.net/",
    }),
  });
  const workday = { from: ClockTime.make("09:00"), until: ClockTime.make("18:00") };
  const today = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
  yield* desk.setReplyTimes({
    payload: yield* given(ReplyTimesInput, {
      week: {
        monday: workday,
        tuesday: workday,
        wednesday: workday,
        thursday: workday,
        friday: workday,
        saturday: { from: ClockTime.make("10:00"), until: ClockTime.make("14:00") },
        sunday: null,
      },
      restDays: [
        {
          day: CalendarDate.addDays(today, 20),
          name: { en: "Day out with everybody", de: "Betriebsausflug", ja: "社員旅行" },
          shift: null,
        },
      ],
      targets: noTargets,
      showsTargets: false,
      showsHours: true,
      departments: [],
      reminders: [],
    }),
  });
  // Two in the morning in Tokyo.
  const night = DateTime.add(DateTime.startOf(yield* DateTime.now, "day"), { hours: 17 });
  const [server] = yield* setup.servers();
  yield* staffContent.addNetworkIssue({
    payload: yield* given(NetworkIssueInput, {
      title: { en: "Mails arrive late", de: "E-Mails kommen verspätet an" },
      kind: "outage",
      serverId: server?.id ?? null,
      parts: ["mail"],
      priority: "medium",
      startsAt: DateTime.subtract(night, { days: 9, hours: 4 }),
      update: {
        status: "resolved",
        body: { en: "A queue was full. All mails that waited in it have arrived since." },
        endsAt: DateTime.subtract(night, { days: 9, hours: 1 }),
        nextAt: null,
        isMailed: false,
      },
    }),
  });
  const maintenance = yield* staffContent.addNetworkIssue({
    payload: yield* given(NetworkIssueInput, {
      title: { en: "Maintenance of the storage", de: "Wartung des Speichers" },
      kind: "maintenance",
      serverId: null,
      parts: [],
      priority: "medium",
      startsAt: DateTime.add(night, { days: 5 }),
      update: {
        status: "scheduled",
        body: { en: "Sites may be slow for some minutes." },
        endsAt: DateTime.add(night, { days: 5, hours: 2 }),
        nextAt: null,
        isMailed: false,
      },
    }),
  });
  yield* Effect.forEach(
    [
      {
        title: { en: "Sites may be slow for one night", de: "Websites können in einer Nacht langsam sein" },
        body: {
          en: "We work on the storage. Nothing has to be done on your side.",
          de: "Wir arbeiten am Speicher. Auf Ihrer Seite ist nichts zu tun.",
        },
        publishedAt: DateTime.add(night, { days: 3 }),
        subject: { of: { _tag: "NetworkIssue", id: maintenance }, isAwaited: false },
      },
      {
        title: { en: "A plan for shops", ja: "ネットショップ向けプラン" },
        body: { en: "More memory, more processes, and a backup every hour." },
        publishedAt: null,
        subject: { of: { _tag: "Product", id: shop }, isAwaited: true },
      },
    ] as const,
    (news) =>
      Effect.flatMap(
        given(AnnouncementInput, { readers: "everyone", places: NewsPlace.literals, ...news }),
        (payload) => staffContent.addAnnouncement({ payload }),
      ),
    { discard: true },
  );
  yield* desk.addMailFilter({ payload: yield* given(MailFilterInput, { kind: "subject_start", value: "[SPAM]" }) });
  yield* desk.addCannedReply({
    payload: yield* given(CannedReplyInput, {
      category: "Websites",
      name: "Ask for the address",
      message: {
        en: "Could you tell us the address of the page that does not work?",
        de: "Könnten Sie uns die Adresse der Seite nennen, die nicht funktioniert?",
        ja: "表示されないページのアドレスを教えていただけますか。",
      },
    }),
  });
  return yield* desk.addDepartment({
    payload: yield* given(DepartmentInput, {
      name: { en: "Technical help", de: "Technische Hilfe", ja: "技術サポート" },
      email: helpAddress,
      aliases: [],
      description: {
        en: "Everything about your servers and sites.",
        de: "Alles zu Ihren Servern und Websites.",
        ja: "サーバーとウェブサイトに関するご質問はこちらです。",
      },
      customersOnly: false,
      opensByMail: true,
      hidden: false,
      confirms: true,
      closedBy: "requester",
      asksOpinion: true,
      targets: noTargets,
      closesAfter: null,
    }),
  });
});

/** A campaign that is ready to go, and mails that go out by themselves. */
const mailings = Effect.fn("Sample.mailings")(function* ({ staff }: Browser, starter: ProductId) {
  yield* staff.followUps.add({
    payload: yield* given(FollowUpInput, {
      name: "Tips after the first week",
      enabled: true,
      conditions: { moment: { _tag: "Registered", days: 7 }, customers: anyCustomer },
      draft: {
        en: {
          subject: "Your first week with us",
          body: "{{greeting}}\n\nThree things that our customers find useful: daily backups, the status page and the help articles.\n\n{{signature}}",
        },
        de: {
          subject: "Ihre erste Woche bei uns",
          body: "{{greeting}}\n\nDrei Dinge, die unsere Kundschaft nützlich findet: tägliche Sicherungen, die Statusseite und die Hilfeartikel.\n\n{{signature}}",
        },
      },
      isMarketing: false,
    }),
  });
  yield* staff.followUps.add({
    payload: yield* given(FollowUpInput, {
      name: "Starter is renewed soon",
      enabled: true,
      conditions: {
        moment: { _tag: "Renewal", days: 14, of: { ...anyService, products: [starter] } },
        customers: anyCustomer,
      },
      draft: {
        en: {
          subject: "Starter is renewed in two weeks",
          body: "{{greeting}}\n\nIf it has become too small, Business has five times the storage.\n\n{{signature}}",
        },
      },
      isMarketing: true,
    }),
  });
  yield* staff.campaigns.add({
    payload: yield* given(CampaignInput, {
      name: "New data centre",
      conditions: { ...anyCustomer, services: [{ ...anyService, statuses: ["active"], atLeast: 1, atMost: null }] },
      draft: {
        en: {
          subject: "Your site moves to a faster data centre",
          body: "{{greeting}}\n\nOn the first Sunday of next month, between two and four in the morning, your site moves. You need not do anything.\n\n{{signature}}",
        },
      },
      isMarketing: false,
      portion: 50,
      minutes: 5,
      failureLimit: 10,
    }),
  });
});

/** The smallest plan becomes dearer in a few weeks, and who has it already is told today. */
const raising = Effect.fn("Sample.raising")(function* (
  { staff: { catalog, priceChanges } }: Browser,
  starter: ProductId,
  today: CalendarDate.CalendarDate,
) {
  const { payment } = yield* catalog.product({ params: { id: starter } });
  if (payment._tag !== "Recurring" || !Array.isReadonlyArrayNonEmpty(payment.prices)) return;
  const terms = yield* given(PriceChangeTerms, {
    change: {
      _tag: "Product",
      productId: starter,
      prices: Array.map(payment.prices, ({ currency, cycle, price }) => ({
        currency,
        cycle,
        price: Math.round(price * 0.11) * 10,
      })),
      reach: "everybody",
    },
    day: CalendarDate.addDays(today, 45),
    sparesUnlisted: true,
    sparesPromoted: false,
  });
  const { count } = yield* priceChanges.preview({ payload: terms });
  const reason = {
    en: "Electricity has become a fifth dearer this year.",
    de: "Strom ist in diesem Jahr um ein Fünftel teurer geworden.",
  };
  yield* priceChanges.plan({ payload: { ...terms, count, notice: { on: today, reason } } });
});

/**
 * Somebody signs up, and shows that the address is theirs. Nobody here has a mailbox in which to read the code, so this is
 * written as wsctl would have written it, which only whoever holds its database can do.
 */
export const signUp = Effect.fn("Sample.signUp")(function* (
  baseUrl: string,
  { email, ...person }: typeof Introduction.Encoded,
) {
  const sql = yield* SqlClient.SqlClient;
  const visitor = yield* open(baseUrl);
  const { entrance } = visitor.shared;
  yield* entrance.requestAccountCode({ payload: yield* given(AccountRequest, { email, language: person.language }) });
  const shown = yield* sql`UPDATE sign_ins SET stage = 'new_account', new_user_id = uuidv7(), purpose = null,
    code_digest = null, tries_left = null, sent_at = null WHERE email = ${email} RETURNING email`;
  if (Array.isReadonlyArrayEmpty(shown)) {
    return yield* new Cause.NoSuchElementError(`The database has no ${email}. Is it that of ${baseUrl}?`);
  }
  yield* entrance.register({
    payload: yield* given(Registration, { ...person, key: { password: Redacted.make(password) } }),
  });
  return visitor;
});

/** A colleague who answers tickets, and for whom nothing waits that others look after. She asks another one something in a note. */
const helper = Effect.fn("Sample.helper")(function* (
  baseUrl: string,
  { staff: { admins } }: Browser,
  departmentId: DepartmentId,
  ticketId: TicketId,
  asked: string,
) {
  const support = yield* Effect.orDie(
    Effect.fromOption(Array.findFirst(yield* admins.roles(), ({ name }) => name === "Support")),
  );
  yield* admins.editRole({
    params: { id: support.id },
    payload: {
      name: support.name,
      permissions: support.permissions,
      leavesOut: ["Domain"],
    },
  });
  yield* admins.invite({
    payload: yield* given(Invitations, {
      emails: [colleagueEmail],
      language: "en",
      roleId: support.id,
      departments: [departmentId],
      days: 7,
    }),
  });
  // She would say what she is called and choose a password by the link in her mail.
  const sql = yield* SqlClient.SqlClient;
  yield* sql`UPDATE admins SET (name, notices, password_hash, password_since) = (SELECT 'Grace Hopper', '{}'::jsonb, password_hash, password_since FROM admins WHERE email = ${staffEmail}) WHERE email = ${colleagueEmail}`;
  const colleague = yield* open(baseUrl);
  yield* signIn(colleague, "staff", colleagueEmail);
  yield* colleague.staff.staffTickets.answer({
    params: { id: ticketId },
    payload: yield* written(StaffReplyInput, {
      message: `@${asked}, Lena has called about this as well. Can you tell her what the name costs?`,
      internal: true,
    }),
  });
});

/** Fills the installation at an address, whose database this is. Answers the mails that people wrote meanwhile. */
export const furnish = Effect.fn("Sample.furnish")(function* (baseUrl: string) {
  const office = yield* open(baseUrl);
  yield* signIn(office, "staff", staffEmail);
  const { machine, migration, shop, starter, storage } = yield* catalogue(office);
  const departmentId = yield* publications(baseUrl, office, shop);
  yield* mailings(office, starter);
  yield* questions(office);

  const visitors = yield* Effect.forEach(people, (person) => signUp(baseUrl, person));
  const customers = yield* office.staff.customers.list({ query: {} });
  const exportId = yield* office.staff.reports.addExport({
    payload: yield* given(ExportInput, {
      name: "Customers in Germany",
      kind: "customers",
      columns: ["customer", "company", "email", "country", "registeredOn"],
      filters: [{ column: "country", test: "is", value: "DE" }],
    }),
  });
  // The accountant has the figures of each month on its first day.
  yield* office.staff.reports.addDispatch({
    payload: yield* given(DispatchInput, {
      reports: ["income", "aging"],
      exports: [exportId],
      rhythm: { _tag: "Monthly", day: 1 },
      hour: 8,
      period: "last_month",
      withFiles: true,
      colleagues: Array.map(yield* office.staff.reports.dispatchRecipients(), ({ id }) => id),
      addresses: ["accountant@example.net"],
    }),
  });
  const idOf = (email: string) =>
    Effect.orDie(
      Effect.map(Effect.fromOption(Array.findFirst(customers.entries, (each) => each.email === email)), ({ id }) => id),
    );
  const [visitor] = visitors;
  if (visitor === undefined) return [];

  // Who builds sites for others orders more, and pays less.
  const { customers: accounts } = office.staff;
  const groupId = yield* accounts.addGroup({
    payload: yield* given(GroupInput, {
      name: "Agencies",
      hue: "teal",
      discount: 10_000,
      overdueExempt: true,
      separateInvoices: false,
      separateLines: false,
    }),
  });
  const id = yield* idOf(lena);
  yield* accounts.edit({ params: { id }, payload: { groupId } });

  // One of the family does the books, and the accountant only wants to have the invoices.
  const jonas = yield* visitor.customer.account.inviteMember({
    payload: yield* given(Invitation, {
      email: "jonas@example.com",
      language: "de",
      rights: {
        permissions: ["billing", "quotes", "services"],
        website: null,
        until: null,
        needsSecondStep: false,
      },
    }),
  });
  yield* visitor.customer.account.editContact({
    params: { id: jonas },
    payload: yield* given(ContactDetails, {
      name: "Jonas Schmidt",
      email: "jonas@example.com",
      phone: null,
      company: "",
      address: null,
      taxId: "",
      language: "de",
      copies: ["invoice"],
      isPayer: false,
    }),
  });
  yield* visitor.customer.account.addContact({
    payload: yield* given(ContactDetails, {
      name: "Kanzlei Aydın",
      email: "kanzlei@example.com",
      phone: null,
      company: "",
      address: null,
      taxId: "",
      language: "de",
      copies: ["invoice"],
      isPayer: false,
    }),
  });

  const today = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
  const registrant = {
    givenName: "Lena",
    familyName: "Schmidt",
    organization: "Schmidt & Töchter GmbH",
    email: lena,
    phone: "+49 30 901820",
    address: people[0].address,
  };
  const placement = { gateway: "banktransfer", notes: "", referrer: null, registrant: null } as const;
  const placed = yield* visitor.customer.orders.place({
    payload: yield* given(Placement, {
      ...placement,
      registrant,
      notes: "Please start on Monday.",
      cart: {
        products: [
          {
            productId: starter,
            parentId: null,
            quantity: 1,
            cycle: "monthly",
            domain: "toechter.example",
            choices: [],
            addons: [{ productId: storage, quantity: 3 }],
          },
        ],
        domains: Array.map(["toechter.de", "schmidt-und-toechter.org"], (name) => ({
          name,
          kind: "register" as const,
          years: 1,
          authCode: null,
          extras: [],
          nameservers: [],
          language: null,
        })),
        renewals: [],
        renewedServices: [],
        promotion: "WELCOME",
      },
    }),
  });
  const invoice = yield* office.staff.staffBilling.invoice({ params: { id: placed.invoice.id } });
  yield* Bank.readIn(
    office,
    [
      {
        on: invoice.issuedOn ?? today,
        name: people[0].company,
        text: `Rechnung ${invoice.number ?? ""}`,
        reference: "SEPA 4711",
        amount: Amount.format(invoice.total.amount, invoice.total.currency.decimals),
      },
    ],
    invoice.total.currency.code,
  );
  // One of the domains is registered by hand, the other is still to be.
  const { staffDomains } = office.staff;
  const domains = yield* staffDomains.list({ query: {} });
  yield* Effect.forEach(
    Array.filter(domains.entries, ({ name }) => name === "schmidt-und-toechter.org"),
    Effect.fnUntraced(function* ({ id: domainId }) {
      const params = { id: domainId };
      const domain = yield* staffDomains.get({ params });
      const expiresOn = CalendarDate.addYears(today, domain.years);
      yield* staffDomains.edit({ params, payload: { ...domain, status: "active", expiresOn, nextDue: expiresOn } });
    }),
  );
  // A second order waits for its money.
  const waiting = yield* visitor.customer.orders.place({
    payload: yield* given(Placement, {
      ...placement,
      cart: {
        products: [
          {
            productId: machine,
            parentId: null,
            quantity: 1,
            cycle: "annually",
            domain: "vps1.toechter.example",
            choices: [],
            addons: [],
            answers: { ns1_prefix: Redacted.make("ns1"), ns2_prefix: Redacted.make("ns2") },
          },
        ],
        domains: [],
        renewals: [],
        renewedServices: [],
        promotion: null,
      },
    }),
  });
  // And so do those of the others, so that there is a queue to work off.
  yield* Effect.forEach(
    Array.zip(Array.drop(visitors, 1), ["hanako.example", "souza.example"]),
    Effect.fnUntraced(function* ([{ customer }, domain]) {
      yield* customer.orders.place({
        payload: yield* given(Placement, {
          ...placement,
          cart: {
            products: [
              { productId: starter, parentId: null, quantity: 1, cycle: "monthly", domain, choices: [], addons: [] },
            ],
            domains: [],
            renewals: [],
            renewedServices: [],
            promotion: null,
          },
        }),
      });
    }),
    { discard: true },
  );
  yield* visitor.customer.affiliate.join({ payload: { code: "lena" } });

  yield* office.staff.fields.addField({
    payload: yield* given(NewField, {
      ...field,
      owner: { _tag: "Department", departmentId },
      key: "domain_name",
      name: { en: "Domain", de: "Domain", fr: "Domaine", ja: "ドメイン", "pt-BR": "Domínio", "zh-Hans": "域名" },
      description: { en: "If it is about one.", de: "Falls es um eine geht." },
      shape: { _tag: "Line", most: 253, pattern: null },
    }),
  });
  yield* office.staff.fields.addField({
    payload: yield* given(NewField, {
      ...field,
      owner: { _tag: "Department", departmentId },
      key: "call_back",
      name: { en: "Wants to be called", de: "Wünscht einen Anruf" },
      shape: { _tag: "Tick" },
      staffOnly: true,
    }),
  });
  yield* office.staff.desk.addRule({
    payload: yield* given(TicketRuleInput, {
      name: "Nobody has answered for four hours",
      enabled: true,
      conditions: {
        needs: "all",
        of: [
          { _tag: "Meaning", isNot: false, meanings: ["waiting"] },
          { _tag: "Silence", isNot: false, minutes: 240, inWorkTime: false },
        ],
      },
      does: { ...noAction, priority: "high", note: "This one has waited **too long**." },
      tells: { adminIds: [], department: true },
    }),
  });
  yield* office.staff.desk.addCannedReply({
    payload: yield* given(CannedReplyInput, {
      category: "Domains",
      name: "Domains with umlauts",
      message: {
        en: "Hello {{name}},\n\nyes, {{fields.domain_name}} can have umlauts. Mail programs may show another name that begins with `xn--`. Both are the same.",
        de: "Guten Tag {{name}},\n\nja, {{fields.domain_name}} kann Umlaute haben. In Mailprogrammen steht vielleicht ein anderer Name, der mit `xn--` beginnt. Beide sind derselbe.",
        ja: "{{name}} 様\n\nはい、{{fields.domain_name}} にはウムラウトをお使いいただけます。メールソフトでは `xn--` で始まる名前が表示されることがありますが、どちらも同じものです。",
      },
    }),
  });
  const ticket = yield* visitor.customer.tickets.open({
    payload: yield* written(TicketInput, {
      departmentId,
      subject: "Umlaute im Domainnamen",
      message: "Guten Tag,\n\nkann ich auch töchter.de registrieren?\n\nLena Schmidt",
      priority: "medium",
      serviceId: null,
      answers: { domain_name: Redacted.make("töchter.de") },
    }),
  });
  yield* office.staff.staffTickets.answer({
    params: { id: ticket.id },
    payload: yield* written(StaffReplyInput, {
      message: `Ja, gern: [töchter.de](${baseUrl}/domain-search?name=töchter.de). Nur \`toechter.de\` ist schon **vergeben**.`,
    }),
  });
  yield* office.staff.staffTickets.answer({
    params: { id: ticket.id },
    payload: yield* written(StaffReplyInput, { message: "Waits for the registrar to list the name.", internal: true }),
  });
  yield* visitor.customer.tickets.reply({
    params: { number: ticket.number },
    payload: yield* written(ReplyInput, { message: "Vielen Dank!" }),
  });
  const [ada] = yield* office.staff.projects.colleagues();
  yield* office.staff.staffTickets.edit({
    params: { id: ticket.id },
    payload: yield* given(TicketEdit, { assigneeId: ada?.id ?? null, tags: ["umlaut", "registrar"] }),
  });
  if (ada !== undefined) yield* helper(baseUrl, office, departmentId, ticket.id, ada.name);
  yield* office.staff.staffTickets.watch({ params: { id: ticket.id }, payload: { watches: true } });
  // Two wait for Lena, one of them with an offer, and one is over.
  const design = yield* visitor.customer.tickets.open({
    payload: yield* written(TicketInput, {
      departmentId,
      subject: "Neue Startseite",
      message:
        "Guten Tag,\n\nkönnen Sie uns eine neue Startseite bauen? Die alte ist zu voll geworden.\n\nLena Schmidt",
      priority: "low",
      serviceId: null,
      answers: {},
    }),
  });
  yield* office.staff.staffTickets.bill({
    params: { id: design.id },
    payload: yield* given(TicketBill, {
      description: "Neue Startseite",
      terms: { _tag: "Hours", hours: 8, rate: 6000 },
      taxable: true,
      offer: { details: "Entwurf, Umsetzung und eine Runde mit Änderungen.", dueOn: null },
    }),
  });
  const overwritten = yield* visitor.customer.tickets.open({
    payload: yield* written(TicketInput, {
      departmentId,
      subject: "Alte Fassung einer Seite",
      message: "Guten Tag,\n\nich habe eine Seite überschrieben. Gibt es davon noch eine Sicherung?\n\nLena Schmidt",
      priority: "high",
      serviceId: null,
      answers: {},
    }),
  });
  yield* visitor.customer.tickets.share({
    params: { number: overwritten.number },
    payload: yield* given(CopiesInput, { copies: ["jonas@example.com"] }),
  });
  yield* office.staff.staffTickets.answer({
    params: { id: overwritten.id },
    payload: yield* written(StaffReplyInput, {
      message: "Ja, von jedem der letzten 30 Tage. **Welche Seite** ist es, und welchen Tag sollen wir zurückholen?",
    }),
  });
  const forwarded = yield* visitor.customer.tickets.open({
    payload: yield* written(TicketInput, {
      departmentId,
      subject: "Rechnungen an meine Kanzlei",
      message: "Können Sie die Rechnungen auch gleich an meine Kanzlei schicken?",
      priority: "low",
      serviceId: null,
      answers: {},
    }),
  });
  yield* office.staff.staffTickets.answer({
    params: { id: forwarded.id },
    payload: yield* written(StaffReplyInput, {
      message: "Gern. Tragen Sie die Kanzlei unter **Kontakte** ein, und wählen Sie dort die Kopien der Rechnungen.",
    }),
  });
  const over = { params: { number: forwarded.number } };
  yield* visitor.customer.tickets.close(over);
  const { opinion, replies } = yield* visitor.customer.tickets.get(over);
  yield* Effect.forEach(
    Array.filter(replies, ({ author }) => author === "staff"),
    ({ id: replyId }) =>
      visitor.customer.tickets.rate({ params: { ...over.params, replyId }, payload: { isUseful: true } }),
  );
  yield* visitor.customer.tickets.judge({
    ...over,
    payload: yield* given(OpinionInput, {
      scores: Array.map(opinion?.scores ?? [], ({ adminId }) => ({ adminId, score: 5 as const })),
      comment: "Schnell und klar.",
    }),
  });
  const asked = yield* office.staff.staffTickets.openForGuest({
    payload: yield* written(TicketForGuestInput, {
      departmentId,
      priority: "medium",
      subject: "Can I pay by invoice?",
      message: "We are a school and cannot pay by card.",
      name: "Amélie Laurent",
      email: "amelie@example.com",
      language: "fr",
      answers: {},
    }),
  });
  yield* office.staff.staffTickets.answer({
    params: { id: asked.id },
    payload: yield* written(StaffReplyInput, {
      message: "Oui, bien sûr. Choisissez « Virement bancaire » lors de la commande : la facture arrive par e-mail.",
    }),
  });
  yield* office.staff.staffTickets.plan({
    params: { id: asked.id },
    payload: yield* given(TicketPlanInput, {
      due: { _tag: "After", hours: 48 },
      limit: "until_reply",
      does: {
        ...noAction,
        answer: "Avez-vous pu passer commande ? Si quelque chose vous manque encore, répondez simplement à ce message.",
      },
    }),
  });

  const advice = yield* office.staff.staffBilling.addInvoice({
    params: { id },
    payload: yield* given(InvoiceInput, {
      due: CalendarDate.addDays(today, 14),
      notes: "",
      lines: [{ description: "Beratung, 2,5 Stunden", amount: 22_500, taxable: true }],
    }),
  });
  yield* office.staff.staffBilling.issueInvoice({ params: { id: advice }, payload: { announce: true } });
  // Half an hour too much was written down.
  const { lines } = yield* office.staff.staffBilling.invoice({ params: { id: advice } });
  yield* office.staff.staffBilling.addCreditNote({
    params: { id: advice },
    payload: yield* given(CreditNoteInput, {
      lines: Array.map(lines, (line) => ({ id: line.id, amount: 4500 })),
      reason: "Es waren nur 2 Stunden",
      time: null,
      notify: true,
    }),
  });
  // Lena says herself what her credit is used for. She was given something for the trouble, and wants to have most of it on
  // her bank account. What is left is less than any of her invoices, so that there is always a rest to pay.
  const charging = Struct.omit(yield* visitor.customer.billing.charging(), ["currency"]);
  yield* visitor.customer.billing.chooseCharging({ payload: { ...charging, usesCredit: false } });
  yield* office.staff.staffBilling.adjustCredit({
    params: { id },
    payload: yield* given(CreditChange, {
      _tag: "Given",
      cause: "compensation",
      amount: 2500,
      note: "Für den Ausfall am Wochenende",
      notify: true,
    }),
  });
  yield* visitor.customer.billing.requestPayout({
    payload: yield* given(PayoutWish, {
      amount: 2000,
      account: { holder: "Lena Schmidt", number: "DE89 3704 0044 0532 0130 00", bank: "", bic: "" },
    }),
  });
  // Work by the hour comes with the next invoice that Lena gets anyway.
  yield* office.staff.staffBilling.addBillable({
    params: { id },
    payload: yield* given(BillableInput, {
      description: "Pflege der Websites",
      worth: { _tag: "Hours", hours: 1.5, rate: 9000 },
      taxable: true,
      plan: { _tag: "NextInvoice" },
      note: "",
    }),
  });
  // What everybody who deals with Lena should know.
  yield* office.staff.customerNotes.add({
    params: { id },
    payload: yield* given(NoteInput, {
      text: "Pays by **bank transfer** only. Wants a call before anything on toechter.de changes.",
      sticky: true,
    }),
  });
  // Lena is asked to pay all that is open with one payment.
  yield* office.staff.staffBilling.gatherInvoices({
    params: { id },
    payload: { invoices: [waiting.invoice.id, advice], announce: true },
  });
  const quote = yield* office.staff.staffQuotes.add({
    payload: yield* given(QuoteInput, {
      recipient: { _tag: "Customer", id },
      subject: "Umzug von drei Websites",
      validUntil: CalendarDate.addDays(today, 30),
      introduction:
        "Gern übernehmen wir den Umzug Ihrer drei Websites. Vorher richten wir bei uns eine Kopie ein, die Sie in Ruhe prüfen können.",
      lines: [
        {
          description: "Umzug einer Website",
          details: "Mit Datenbank, Postfächern und Weiterleitungen",
          quantity: 3,
          unitPrice: 4900,
          discount: 10_000,
          taxable: true,
        },
      ],
      deposit: { share: 30_000, restAfter: 14 },
      steps: [
        { name: "Kopie einrichten", begins: "Zahlung der Anzahlung", takes: "2 Werktage" },
        { name: "Prüfen", begins: "Kopie ist fertig", takes: "1 Woche" },
        { name: "Domains umstellen", begins: "Freigabe", takes: "1 Wochenende" },
      ],
      notes: "Der Umzug findet an einem Wochenende statt.",
      staffNotes: "Die Zugangsdaten schickt uns die bisherige Agentur.",
    }),
  });
  yield* office.staff.staffQuotes.send({ params: { id: quote } });

  const { projects, projectSetup } = office.staff;
  // Whoever orders the move of a website gets a project with these tasks.
  yield* projectSetup.addTaskList({
    payload: yield* given(TaskListInput, {
      name: "Site migration",
      productId: migration,
      way: "Fixed",
      responsible: "fewest",
      tasks: [
        { title: "List the sites and mailboxes", days: 0, assigneeId: null },
        { title: "Set up the account", days: 1, assigneeId: null },
        { title: "Copy files and databases", days: 2, assigneeId: null },
        { title: "Customer checks the copy", days: 4, assigneeId: null },
        { title: "Switch the domain", days: 5, assigneeId: ada?.id ?? null },
        { title: "Watch for a week, then tidy up", days: 12, assigneeId: null },
      ],
    }),
  });
  yield* projectSetup.addTaskList({
    payload: yield* given(TaskListInput, {
      name: "Online shop",
      productId: null,
      way: "Hours",
      responsible: null,
      tasks: [
        { title: "Set up the shop", days: 3, assigneeId: null },
        { title: "Connect payments", days: 5, assigneeId: null },
        { title: "Place a test order", days: 6, assigneeId: null },
      ],
    }),
  });

  // The move is planned as a project, which Lena follows in her account.
  const moving = yield* projects.create({
    payload: yield* given(ProjectInput, {
      title: "Umzug von drei Websites",
      customerId: id,
      assigneeId: ada?.id ?? null,
      status: "open",
      startsOn: today,
      dueOn: CalendarDate.addDays(today, 21),
      serviceId: null,
      draft: "https://kopie.toechter.example/",
      costs: { terms: { _tag: "Hours", rate: null }, hours: 8 },
      ticketId: null,
      taskListId: null,
      tasks: Array.map(
        [
          { title: "Kopie der Websites einrichten", dueOn: CalendarDate.addDays(today, 7) },
          {
            title: "Kopie prüfen",
            dueOn: CalendarDate.addDays(today, 14),
            assigneeId: "customer",
            checklist: ["Alle Seiten sind da", "Bilder und Preise stimmen", "Eine Testbestellung kommt an"],
          },
          { title: "Umzug am Wochenende", dueOn: CalendarDate.addDays(today, 21) },
        ],
        (task) => ({ assigneeId: ada?.id ?? null, checklist: [], ...task }),
      ),
    }),
  });
  const {
    tasks: [copied],
  } = yield* projects.get({ params: { id: moving } });
  if (ada !== undefined && copied !== undefined) {
    yield* projects.enterTime({
      params: { id: moving },
      payload: yield* given(TimeInput, {
        adminId: ada.id,
        taskId: copied.id,
        span: { _tag: "Day", day: today, minutes: 105 },
        note: "Dateien, Datenbanken und die Umleitung alter Adressen",
        isCharged: true,
      }),
    });
    yield* projects.tick({ params: { id: moving, taskId: copied.id }, payload: { isDone: true } });
  }
  yield* projects.post({
    params: { id: moving },
    payload: yield* written(ProjectMessageInput, {
      message: "Die Kopie Ihrer Websites ist eingerichtet. Die Zugangsdaten zum Prüfen kommen gleich per E-Mail.",
      toCustomer: true,
    }),
  });
  yield* raising(office, starter, today);
  yield* office.staff.logs.orderDaily({ payload: { tasks: null } });
  // Somebody has moved websites, and looks where their names lead now.
  yield* office.staff.logs.orderDaily({ payload: { tasks: ["look"] } });
  return lettersAbout(ticket.number);
});

/**
 * Has the panel in Tokyo set up all hosting from now on, and Lena's website be there already. The sample leaves that out,
 * as only some who fill an installation with it have a panel that answers.
 */
export const placeHosting = Effect.fn("Sample.placeHosting")(function* ({
  staff: { catalog, setup, staffServices },
}: Browser) {
  const hosting = Array.filter(yield* catalog.products(), ({ kind }) => kind === "hosting");
  const placed = yield* Effect.forEach(hosting, ({ id, place }) =>
    Effect.gen(function* () {
      const params = { id };
      const before = yield* catalog.product({ params });
      const settings = {
        package: place?.slug ?? "",
        dedicatedIp: false,
        reseller: false,
        resellerAccounts: null,
        resellerDiskGigabytes: null,
        resellerTrafficGigabytes: null,
        oversell: false,
        keepDns: false,
      };
      const delivery = { _tag: "Account", plan: { name: "cpanel", settings }, serverGroup: "shared" } as const;
      yield* catalog.editProduct({ params, payload: { ...before, delivery, upgrades: [] } });
      return { params, payload: { ...before, delivery } };
    }),
  );
  // Customers can switch between them once all are at the panel.
  yield* Effect.forEach(placed, (product) => catalog.editProduct(product), { discard: true });
  const [server] = yield* setup.servers();
  const { entries } = yield* staffServices.list({ query: { search: "toechter.example", status: "active" } });
  yield* Effect.forEach(entries, ({ id }) =>
    Effect.gen(function* () {
      const params = { id };
      const { billing: _, ...service } = yield* staffServices.get({ params });
      // Its add-on has the same domain, and is not at the panel.
      if (service.parent !== null) return;
      const place = { serverId: server?.id ?? null, username: "toechter" };
      yield* staffServices.edit({ params, payload: { ...service, ...place, firstAmount: service.first.amount } });
    }),
  );
});
