/**
 * Fills a fresh installation through its API, as people would, so that there
 * is something to see on every page.
 */
import { Array, DateTime, Effect, Redacted, Schema, Struct } from "effect";

import { CustomerEdit, GroupInput, Registration } from "#domain/Accounts";
import { AddonInput } from "#domain/Addons";
import { CalendarEventInput } from "#domain/Calendar";
import * as CalendarDate from "#domain/CalendarDate";
import { CampaignInput } from "#domain/Campaigns";
import { anyCustomer, anyService } from "#domain/Conditions";
import { AnnouncementInput, ArticleInput, CategoryInput, NetworkIssueInput } from "#domain/Content";
import { CurrencyInput } from "#domain/Currencies";
import { ExtensionInput } from "#domain/Extensions";
import { FollowUpInput } from "#domain/FollowUps";
import { NewHook, unconditional } from "#domain/Hooks";
import type { ProductId } from "#domain/Ids";
import { InvoiceInput } from "#domain/Invoices";
import { MailAccountInput } from "#domain/MailAccounts";
import { GatewayInput } from "#domain/Modules";
import { BoardNoteInput } from "#domain/Notes";
import { OptionGroupInput } from "#domain/Options";
import { Placement } from "#domain/Orders";
import { ReceivedPayment } from "#domain/Payments";
import { ProductGroupInput } from "#domain/ProductGroups";
import { ProductInput } from "#domain/Products";
import { PromotionInput } from "#domain/Promotions";
import { QuoteInput } from "#domain/Quotes";
import { ServerInput } from "#domain/Servers";
import { Settings } from "#domain/Settings";
import {
  CannedReplyInput,
  DepartmentInput,
  GuestTicketInput,
  MailFilterInput,
  ReplyInput,
  StaffReplyInput,
  TicketInput,
  type TicketNumber,
  ticketTag,
} from "#domain/Support";
import { TaxRuleInput } from "#domain/TaxRules";
import { OwnTemplateInput } from "#domain/Templates";
import { TodoInput } from "#domain/Todos";

import { type Browser, given, open, password, signIn } from "./Browser.ts";

export const staffEmail = "ada@example.com";
export const lena = "lena@example.com";
export const hanako = "hanako@example.com";

const message = (input: string): FormData => {
  const form = new FormData();
  form.append("input", input);
  return form;
};
const written = <A, I>(schema: Schema.Codec<A, I>, value: I) =>
  given(schema, value).pipe(
    Effect.flatMap(Schema.encodeEffect(Schema.fromJsonString(schema))),
    Effect.orDie,
    Effect.map(message),
  );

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

const profile = { company: "", phone: null, taxId: "", timeZone: null, marketing: true } as const;
export const people = [
  {
    ...profile,
    name: "Lena Schmidt",
    company: "Schmidt & Töchter GmbH",
    phone: "+49 30 901820",
    email: lena,
    language: "de",
    currency: "EUR",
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
    email: "joao@example.com",
    language: "pt-BR",
    currency: "USD",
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
] as const satisfies ReadonlyArray<Omit<typeof Registration.Encoded, "password">>;

const catalogue = Effect.fn("Sample.catalogue")(function* ({ staff }: Browser) {
  const { catalog, mailTemplates, setup } = staff;
  yield* setup.addCurrency({ payload: yield* given(CurrencyInput, { code: "USD", decimals: 2, rate: 1.1 }) });
  yield* setup.addCurrency({ payload: yield* given(CurrencyInput, { code: "JPY", decimals: 0, rate: 160 }) });
  const settings = yield* setup.settings();
  yield* setup.saveSettings({
    payload: {
      ...settings,
      ...(yield* given(Settings, {
        ...(yield* Effect.orDie(Schema.encodeEffect(Settings)(settings))),
        companyEmail: "hello@example.com",
        companyAddress: "千代田区丸の内1-1-1",
        affiliates: true,
        taxes: true,
        nameservers: ["ns1.example.net", "ns2.example.net"],
      })),
    },
  });
  yield* Effect.forEach(
    [
      { country: "JP", rate: 10_000, name: { en: "Consumption tax", ja: "消費税" } },
      { country: "DE", rate: 19_000, name: { en: "VAT", de: "USt." } },
    ],
    (rule) =>
      Effect.flatMap(given(TaxRuleInput, { level: 1, area: null, follows: false, ...rule }), (payload) =>
        setup.addTaxRule({ payload }),
      ),
  );
  yield* setup.saveGateway({
    payload: yield* given(GatewayInput, {
      name: "banktransfer",
      enabled: true,
      settings: {
        instructions: {
          en: "Please send the amount to IBAN DE02 1203 0000 0000 2020 51 and name the invoice.",
          de: "Bitte überweisen Sie den Betrag an die IBAN DE02 1203 0000 0000 2020 51 und geben Sie die Rechnung an.",
          ja: "請求書番号を添えて、IBAN DE02 1203 0000 0000 2020 51 へお振り込みください。",
        },
      },
    }),
  });
  yield* staff.planning.addTodo({
    payload: yield* given(TodoInput, {
      title: "Renew the contract with the data centre",
      text: "The prices for power go up in spring.",
      dueOn: null,
      assigneeId: null,
      status: "pending",
    }),
  });
  const meetsOn = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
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
    }),
  });
  yield* staff.planning.addNote({
    payload: yield* given(BoardNoteInput, {
      title: "Telephone",
      text: "From ten to six, Monday to Friday. Whoever is in first switches it on.",
      hue: "yellow",
      readers: [],
      editors: [],
    }),
  });
  yield* Effect.forEach(
    [
      {
        name: "Orders and tickets",
        events: ["OrderPlaced", "TicketOpened"],
        destination: { _tag: "Mail", to: ["office@example.com"] },
      },
      {
        name: "Bookkeeping",
        events: ["InvoiceIssued", "InvoicePaid", "PaymentRefunded"],
        destination: { _tag: "Program", url: "https://books.example/wsctl" },
      },
    ] as const,
    (hook) =>
      Effect.flatMap(
        given(NewHook, { enabled: true, conditions: unconditional, withContact: false, language: "en", ...hook }),
        (payload) => staff.hooks.add({ payload }),
      ),
  );
  yield* setup.addServer({
    payload: yield* given(ServerInput, {
      name: "Tokyo 1",
      hostname: "tokyo1.example.net",
      ip: "203.0.113.10",
      port: null,
      verified: true,
      username: "root",
      nameservers: ["ns1.example.net", "ns2.example.net"],
      maxAccounts: 200,
      disabled: false,
      groupName: "shared",
      module: "cpanel",
      secret: Redacted.make("not a token"),
    }),
  });
  // It waits until somebody signs in at Google, which nobody does here.
  yield* setup.addMailAccount({
    payload: yield* given(MailAccountInput, {
      address: "hello@example.com",
      service: { _tag: "Google", clientId: "aoi-hosting.apps.googleusercontent.com" },
      departmentId: null,
      sends: false,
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

  const hosting = yield* catalog.addGroup({
    payload: yield* given(ProductGroupInput, {
      name: { en: "Web hosting", de: "Webhosting", ja: "レンタルサーバー", "zh-Hans": "虚拟主机" },
      slug: "web-hosting",
      headline: { en: "Your site, up in a minute.", de: "Ihre Website, in einer Minute online." },
      hidden: false,
    }),
  });
  const machines = yield* catalog.addGroup({
    payload: yield* given(ProductGroupInput, {
      name: { en: "Virtual servers", de: "Virtuelle Server", ja: "VPS" },
      slug: "virtual-servers",
      headline: { en: "Root access, and nobody else on your cores." },
      hidden: false,
    }),
  });
  const product = {
    plan: null,
    serverGroup: "",
    setup: "payment",
    requireDomain: false,
    taxable: true,
    hidden: false,
    retired: false,
    welcomeTemplateId: null,
    upgrades: [],
    addons: [],
    optionGroups: [],
    stock: null,
  } as const;
  const recurring = { _tag: "Recurring", billingDay: null, chargeNextDays: 0 } as const;
  const business = yield* catalog.addProduct({
    payload: yield* given(ProductInput, {
      ...product,
      groupId: hosting,
      name: { en: "Business", ja: "ビジネス" },
      slug: "business",
      description: {
        en: "50 GB of storage\n20 mail accounts\nDaily backups",
        de: "50 GB Speicher\n20 E-Mail-Konten\nTägliche Sicherungen",
      },
      kind: "hosting",
      requireDomain: true,
      payment: { ...recurring, prices: inEuros(1200) },
    }),
  });
  const starter = yield* catalog.addProduct({
    payload: yield* given(ProductInput, {
      ...product,
      groupId: hosting,
      name: { en: "Starter", ja: "スターター" },
      slug: "starter",
      description: {
        en: "10 GB of storage\n3 mail accounts",
        de: "10 GB Speicher\n3 E-Mail-Konten",
        ja: "ストレージ 10 GB\nメールアカウント 3 件",
      },
      kind: "hosting",
      requireDomain: true,
      payment: { ...recurring, prices: inEuros(500, 900) },
      upgrades: [business],
    }),
  });
  yield* catalog.addProduct({
    payload: yield* given(ProductInput, {
      ...product,
      groupId: hosting,
      name: { en: "Site migration", de: "Umzug Ihrer Website" },
      slug: "site-migration",
      description: { en: "We move your site from another provider to us." },
      kind: "other",
      payment: { _tag: "Onetime", prices: [{ currency: "EUR", cycle: "onetime", price: 4900, setupFee: 0 }] },
      stock: 3,
    }),
  });
  const machine = yield* catalog.addProduct({
    payload: yield* given(ProductInput, {
      ...product,
      groupId: machines,
      name: { en: "VPS S" },
      slug: "vps-s",
      description: { en: "2 cores, 4 GB of memory, 80 GB of storage" },
      kind: "server",
      plan: { name: "cpanel", settings: { package: "vps-s", dedicatedIp: true, reseller: false } },
      serverGroup: "shared",
      payment: { ...recurring, prices: inEuros(900) },
    }),
  });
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
          moduleKey: "os",
          hidden: false,
          values: [
            { id: null, name: { en: "Debian 13" }, moduleValue: "debian-13", hidden: false, prices: [] },
            {
              id: null,
              name: { en: "Windows Server" },
              moduleValue: "windows",
              hidden: false,
              prices: inEuros(1500),
            },
          ],
        },
        {
          id: null,
          kind: "toggle",
          name: { en: "Snapshots", de: "Schnappschüsse" },
          moduleKey: "snapshots",
          moduleValue: "1",
          hidden: false,
          prices: inEuros(200),
        },
        {
          id: null,
          kind: "quantity",
          name: { en: "More IPv4 addresses", de: "Weitere IPv4-Adressen" },
          moduleKey: "ips",
          hidden: false,
          minimum: 0,
          maximum: 8,
          prices: inEuros(150),
        },
      ],
    }),
  });
  yield* catalog.addAddon({
    payload: yield* given(AddonInput, {
      name: { en: "Hourly backups", de: "Stündliche Sicherungen" },
      description: { en: "Kept for 30 days." },
      taxable: true,
      retired: false,
      products: [starter, business],
      prices: inEuros(300),
    }),
  });
  yield* Effect.forEach(["com", "de", "jp", "org"], (extension, index) =>
    Effect.flatMap(
      given(ExtensionInput, {
        extension,
        registrar: null,
        authCodeRequired: true,
        idProtection: extension !== "jp",
        graceDays: 30,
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
  yield* catalog.addPromotion({
    payload: yield* given(PromotionInput, {
      code: "WELCOME",
      discount: { _tag: "Percent", rate: 10_000 },
      recurring: false,
      renewals: null,
      cycles: [],
      products: [],
      startsOn: null,
      endsOn: null,
      maxUses: 100,
      oncePerCustomer: true,
      newCustomersOnly: false,
      notes: "",
    }),
  });
  return { starter, machine };
});

const publications = Effect.fn("Sample.publications")(function* ({ staff }: Browser) {
  const { desk, staffContent } = staff;
  yield* staffContent.addAnnouncement({
    payload: yield* given(AnnouncementInput, {
      title: { en: "A second data centre", de: "Ein zweites Rechenzentrum", ja: "新しいデータセンターのお知らせ" },
      body: { en: "From today, new servers can also be placed in Osaka.\n\nNothing changes for yours." },
      published: true,
      publishedAt: DateTime.makeUnsafe("2026-01-12T09:00:00Z"),
    }),
  });
  const basics = yield* staffContent.addCategory({
    payload: yield* given(CategoryInput, {
      parentId: null,
      name: { en: "First steps", de: "Erste Schritte" },
      hidden: false,
      position: 1,
    }),
  });
  yield* staffContent.addArticle({
    payload: yield* given(ArticleInput, {
      categoryId: basics,
      hidden: false,
      title: { en: "How to point a domain to us", de: "So leiten Sie eine Domain zu uns" },
      body: {
        en: "Enter our two name servers at your registrar.\n\nIt can take a day until everyone sees the change.",
      },
    }),
  });
  yield* staffContent.addNetworkIssue({
    payload: yield* given(NetworkIssueInput, {
      title: { en: "Maintenance of the storage", de: "Wartung des Speichers" },
      body: { en: "Sites may be slow for some minutes." },
      kind: "maintenance",
      serverId: null,
      priority: "medium",
      status: "scheduled",
      startsAt: DateTime.makeUnsafe("2030-03-01T01:00:00Z"),
      endsAt: DateTime.makeUnsafe("2030-03-01T03:00:00Z"),
    }),
  });
  yield* desk.addMailFilter({ payload: yield* given(MailFilterInput, { kind: "subject_start", value: "[SPAM]" }) });
  yield* desk.addCannedReply({
    payload: yield* given(CannedReplyInput, {
      name: "Ask for the address",
      message: "Could you tell us the address of the page that does not work?",
    }),
  });
  return yield* desk.addDepartment({
    payload: yield* given(DepartmentInput, {
      name: { en: "Technical help", de: "Technische Hilfe", ja: "技術サポート" },
      email: helpAddress,
      description: { en: "Everything about your servers and sites." },
      customersOnly: false,
      hidden: false,
      position: 1,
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
    }),
  });
});

/** Fills the installation at an address. Answers the mails that people wrote meanwhile. */
export const furnish = Effect.fn("Sample.furnish")(function* (baseUrl: string) {
  const office = yield* open(baseUrl);
  yield* signIn(office, "staff", staffEmail);
  const { machine, starter } = yield* catalogue(office);
  const departmentId = yield* publications(office);
  yield* mailings(office, starter);

  const visitors = yield* Effect.forEach(people, (person) =>
    Effect.gen(function* () {
      const visitor = yield* open(baseUrl);
      yield* visitor.shared.entrance.register({
        payload: yield* given(Registration, { ...person, password: Redacted.make(password) }),
      });
      return visitor;
    }),
  );
  const customers = yield* office.staff.customers.list({ query: {} });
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
    }),
  });
  const id = yield* idOf(lena);
  const account = yield* accounts.get({ params: { id } });
  yield* accounts.edit({
    params: { id },
    payload: { ...Struct.pick(account, Struct.keys(CustomerEdit.fields)), groupId },
  });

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
        products: [{ productId: starter, cycle: "monthly", domain: "toechter.example", choices: [], addons: [] }],
        domains: [
          { name: "toechter.de", kind: "register", years: 1, authCode: null, idProtection: false, nameservers: [] },
        ],
        promotion: "WELCOME",
      },
    }),
  });
  const invoice = yield* office.staff.staffBilling.invoice({ params: { id: placed.invoice.id } });
  yield* office.staff.staffBilling.addPayment({
    params: { id: placed.invoice.id },
    payload: yield* given(ReceivedPayment, {
      gateway: "banktransfer",
      reference: "SEPA 4711",
      amount: invoice.total.amount,
      fee: 0,
      note: "",
    }),
  });
  // A second order waits for its money.
  yield* visitor.customer.orders.place({
    payload: yield* given(Placement, {
      ...placement,
      cart: {
        products: [{ productId: machine, cycle: "annually", domain: null, choices: [], addons: [] }],
        domains: [],
        promotion: null,
      },
    }),
  });
  yield* visitor.customer.affiliate.join();

  const ticket = yield* visitor.customer.tickets.open({
    payload: yield* written(TicketInput, {
      departmentId,
      subject: "Umlaute im Domainnamen",
      message: "Guten Tag,\n\nkann ich auch töchter.de registrieren?\n\nLena Schmidt",
      priority: "medium",
      serviceId: null,
    }),
  });
  yield* office.staff.staffTickets.answer({
    params: { id: ticket.id },
    payload: yield* written(StaffReplyInput, { message: "Ja, gern. Suchen Sie einfach danach im Shop." }),
  });
  yield* office.staff.staffTickets.answer({
    params: { id: ticket.id },
    payload: yield* written(StaffReplyInput, { message: "Waits for the registrar to list the name.", internal: true }),
  });
  yield* visitor.customer.tickets.reply({
    params: { number: ticket.number },
    payload: yield* written(ReplyInput, { message: "Vielen Dank!" }),
  });
  yield* office.staff.staffTickets.openForGuest({
    payload: yield* written(GuestTicketInput, {
      departmentId,
      subject: "Can I pay by invoice?",
      message: "We are a school and cannot pay by card.",
      priority: "low",
      name: "Amélie Laurent",
      email: "amelie@example.com",
      language: "fr",
    }),
  });

  const today = yield* DateTime.withCurrentZoneOffset(CalendarDate.today, 0);
  yield* office.staff.staffBilling.addInvoice({
    params: { id },
    payload: yield* given(InvoiceInput, {
      due: CalendarDate.addDays(today, 14),
      notes: "",
      lines: [{ description: "Beratung, 2 Stunden", amount: 18_000, taxable: true }],
    }),
  });
  const quote = yield* office.staff.staffQuotes.add({
    payload: yield* given(QuoteInput, {
      recipient: { _tag: "Customer", id },
      subject: "Umzug von drei Websites",
      validUntil: CalendarDate.addDays(today, 30),
      notes: "Der Umzug findet an einem Wochenende statt.",
      lines: [{ description: "Umzug einer Website", quantity: 3, unitPrice: 4900, discount: 10_000, taxable: true }],
    }),
  });
  yield* office.staff.staffQuotes.send({ params: { id: quote } });
  yield* office.staff.logs.orderDaily();
  return lettersAbout(ticket.number);
});
