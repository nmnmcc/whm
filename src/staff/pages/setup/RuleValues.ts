/** What each rule of the operator is set to, in words, for where two of its values stand beside each other. */
import { Array, Equal, Option, Predicate, Record, String } from "effect";
import { IpNetwork } from "effect/net";
import type { Html } from "effect/ui/html";

import { WrittenAddress } from "#components/Address";
import { Cut } from "#components/Show";
import type { Wording } from "#components/Words";
import type { Address } from "#domain/Address";
import type { Amount } from "#domain/Amount";
import { Charge } from "#domain/Charge";
import { Recurring } from "#domain/Cycle";
import { endonyms, Language } from "#domain/Language";
import type { Color } from "#domain/Look";
import type { Currency } from "#domain/Money";
import { nameOfNetwork } from "#domain/Networks";
import { nameOfStatistics } from "#domain/Others";
import { Renewed, type SettingsForm } from "#domain/Settings";
import type { RuleName } from "#domain/SettingsVersions";
import type { DepartmentView } from "#domain/Support";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

/** One thing that a value says. One with many has a line for each. */
type Line =
  | {
      readonly text: string;
      /** What the text is about, if the value has several of them. */
      readonly about?: string;
      readonly color?: Color;
    }
  | { readonly address: Address; readonly names: ReadonlyArray<string> };

type Telling = { readonly [Rule in RuleName]: (value: SettingsForm[Rule]) => ReadonlyArray<Line> };

export interface Known {
  /** The first one is the default one, in which the rules have their amounts. */
  readonly currencies: ReadonlyArray<Currency>;
  readonly departments: ReadonlyArray<Pick<typeof DepartmentView.Type, "id" | "name">>;
}

const line = (text: string): ReadonlyArray<Line> => (String.isEmpty(text) ? [] : [{ text }]);

/** Nothing is said of what has no value. */
const perhaps =
  <A>(tell: (value: A) => string) =>
  (value: A | null) =>
    value === null ? [] : line(tell(value));
const text = perhaps((value: string) => value);
const address = perhaps(({ href }: URL) => href);

const each =
  <A>(tell: (value: A) => string) =>
  (values: ReadonlyArray<A>): ReadonlyArray<Line> =>
    Array.map(values, (value) => ({ text: tell(value) }));
const all = each((value: string) => value);
const allNamed = <Name extends string>(names: { readonly [Each in Name]: string }) =>
  each((value: Name) => names[value]);

const named =
  <Name extends string>(names: { readonly [Each in Name]: string }) =>
  (value: Name | null) =>
    value === null ? [] : line(names[value]);

const translated = (value: Readonly<Partial<Record<Language, string>>>): ReadonlyArray<Line> =>
  Array.flatMap(Language.literals, (language) => {
    const said = value[language] ?? "";
    return String.isEmpty(said) ? [] : [{ about: endonyms[language], text: said }];
  });

const tellingIn = (words: Wording, texts: StaffTexts, { currencies, departments }: Known): Telling => {
  const { format, messages, naming, translate } = words;
  const { vocabulary } = messages;
  const { setup, titles } = texts;
  const own = setup.settings;

  const money = (amount: Amount) =>
    Array.match(currencies, { onEmpty: () => "–", onNonEmpty: ([currency]) => format.money({ amount, currency }) });
  const count = perhaps(format.number);
  const days = perhaps(format.days);
  const hours = perhaps(format.hours);
  const minutes = perhaps(format.minutes);
  const megabytes = (value: number) => line(`${format.number(value)} ${own.megabytes}`);
  const amount = perhaps(money);
  const onOff = (isOn: boolean) => line(isOn ? setup.isOn : setup.isOff);
  const charge = (value: Charge): string =>
    Charge.match(value, {
      Share: ({ rate }) => format.rate(rate),
      Fixed: ({ amount: fixed }) => money(fixed),
    });
  const series = (value: SettingsForm["proformaNumbers"]): ReadonlyArray<Line> =>
    value === null ? [] : [{ text: value.format }, { text: vocabulary.restart[value.restarts] }];
  const link = ({ label, url }: SettingsForm["footerLinks"][number]): Line => ({
    about: translate(label),
    text: url.href,
  });

  return {
    companyName: text,
    companyEmail: text,
    companyAddress: (at) => (at === null ? [] : [{ address: at, names: [] }]),
    companyTaxId: text,
    language: named(endonyms),
    timeZone: (zone) => line(zone.id),
    termsUrl: address,
    privacyUrl: address,

    brandColor: (color) => [{ text: color, color }],
    brandPalette: named(setup.look.palette),
    brandCorners: named(setup.look.corners),
    ownStyles: text,

    maintenance: onOff,
    maintenanceText: translated,
    maintenanceUrl: address,

    startHeadline: translated,
    startText: translated,
    startParts: allNamed(setup.front.parts),
    startPanels: each(({ title }) => translate(title)),
    menu: Array.map((entry) => (entry._tag === "Page" ? { text: setup.pages[entry.page] } : link(entry))),
    footerLinks: Array.map(link),
    socialAccounts: Array.map(({ network, url }) => ({ about: nameOfNetwork(network), text: url.href })),
    pageHeader: translated,
    pageFooter: translated,

    documentPaper: named(setup.documents.paper),
    documentLogoWidth: (width) => line(`${format.number(width)} mm`),
    documentHeader: translated,
    documentFooter: translated,
    payTo: translated,
    documentFileName: text,
    mailsCarryDocuments: onOff,

    invoiceNumbers: series,
    proformaNumbers: series,
    creditNoteNumbers: series,
    debitNoteNumbers: series,
    invoiceDaysBefore: (before) =>
      Array.map(Renewed.literals, (what) => ({
        about: what === "domains" ? titles.Domains : own.flow.renewed[what],
        text: format.days(before[what]),
      })),
    billOnRegistrationDay: onOff,
    renewAhead: onOff,
    renewAheadDays: (ahead) =>
      Array.map(Recurring.literals, (cycle) => ({ about: vocabulary.cycle[cycle], text: format.days(ahead[cycle]) })),
    onlyOneUnpaid: onOff,
    remindDaysBefore: days,
    remindQuotes: days,
    overdueNoticeDays: each(format.days),
    applyCredit: onOff,
    creditMinimum: amount,
    creditMaximum: amount,
    creditLimit: amount,
    creditNeedsOrder: onOff,
    groupLines: onOff,
    jointPayments: onOff,
    chargeDaysBefore: days,
    chargeAgain: (again) =>
      again === null
        ? []
        : [
            { about: own.againEvery, text: format.days(again.every) },
            { about: own.againTimes, text: format.number(again.times) },
          ],
    gatewayChoice: onOff,
    payMethodsRemovable: onOff,
    endingNoticeDay: count,
    keepExpiredMethods: onOff,
    lateFee: (late) =>
      late === null
        ? []
        : [
            { text: charge(late.fee) },
            ...(late.minimum === null ? [] : [{ about: own.lateFeeMinimum, text: money(late.minimum) }]),
            { about: own.from.afterDue, text: format.days(late.after) },
          ],
    cancelInvoicesAfter: days,
    suspendAfter: days,
    unsuspendWhenPaid: onOff,
    terminateAfter: days,
    cancelOrdersAfter: days,
    restAfter: days,
    creditDowngrades: onOff,
    customerActions: allNamed(vocabulary.machineAction),
    handWork: perhaps((department) =>
      Option.match(
        Array.findFirst(departments, ({ id }) => id === department),
        { onNone: () => department, onSome: ({ name }) => translate(name) },
      ),
    ),
    accountNames: named(own.accountNames),
    panelPasswordLength: count,
    panelPasswordSigns: onOff,
    acceptPaidOrders: onOff,
    checkNewCustomers: onOff,
    afterOrder: named(own.afterOrder),
    mailFirstInvoice: onOff,
    firstInvoiceDays: days,

    taxes: onOff,
    taxInclusive: onOff,
    taxCompound: onOff,
    taxPerLine: onOff,
    taxDomains: onOff,
    taxLateFees: onOff,
    taxWrittenLines: onOff,

    registration: named(setup.registration),
    verifyEmail: onOff,
    requiredFields: allNamed(vocabulary.profileField),
    lockedFields: allNamed(vocabulary.profileField),
    askForConsent: onOff,
    consentText: translated,
    chooseMails: onOff,
    cancellation: onOff,
    panelLinks: Array.map(({ name, page }) => ({ about: vocabulary.panelPage[page], text: translate(name) })),

    affiliates: onOff,
    commission: (value) => line(charge(value)),
    commissionMaturesAfter: days,
    minimumPayout: amount,

    closeTicketsAfter: hours,
    ticketNumbers: text,
    keepPlaceInQueue: onOff,
    latestMessageFirst: onOff,
    reopenByMail: onOff,
    copiesByMail: onOff,
    attachmentTypes: all,
    attachmentMegabytes: megabytes,

    networkReaders: named(vocabulary.readers),
    shareOn: each(nameOfNetwork),

    projects: onOff,
    projectRate: amount,
    projectsShown: (parts) => (parts === null ? [] : allNamed(vocabulary.projectPart)(parts)),

    downloadMegabytes: megabytes,

    copyOfAll: text,
    staffSender: text,
    mailHeader: translated,
    mailSignature: translated,
    mailFooter: translated,

    domainNoticesBefore: each(format.days),
    domainNoticesAfter: each(format.days),
    domainsDueBefore: days,
    syncDomainsEvery: hours,
    syncComingEvery: hours,
    followRegistrars: onOff,
    internationalNames: onOff,
    nameservers: all,
    domainContact: (contact) =>
      contact === null
        ? []
        : [
            {
              address: contact.address,
              names: Array.filter(
                [contact.givenName, contact.familyName, contact.organization, contact.email, contact.phone],
                String.isNonEmpty,
              ),
            },
          ],
    lateRenewals: onOff,
    customersRelease: onOff,
    customersRemove: onOff,
    premiumDomains: (premium) =>
      premium === null
        ? []
        : [
            ...Array.map(premium.ranges, ({ below, markup }) => ({
              about: `< ${money(below)}`,
              text: charge(markup),
            })),
            { about: own.beyond, text: charge(premium.beyond) },
          ],
    spotlight: all,
    suggestions: count,
    suggestedExtensions: all,

    dailyHour: (hour) => line(format.hour(hour)),
    ratesDaily: onOff,
    pricesFollowRates: onOff,
    keepModuleLogs: days,
    keepIncomingMails: days,
    askForReleases: onOff,
    watchServers: onOff,
    lookAtDomains: onOff,

    bookAccounts: (accounts) =>
      accounts === null
        ? []
        : [
            { about: own.books.receivable, text: accounts.receivable },
            { about: own.books.credit, text: accounts.credit },
            ...Array.map(accounts.revenue, ({ account, country, rate }) => ({
              about: Array.join(
                Array.filter([format.rate(rate), country && format.country(country)], Predicate.isNotUndefined),
                " · ",
              ),
              text: account,
            })),
            { about: own.books.untaxed, text: accounts.untaxed },
            { about: own.books.reverseCharge, text: accounts.reverseCharge },
            { about: own.books.tax, text: accounts.tax },
            ...Array.map(Record.toEntries(accounts.money), ([gateway, account]) => ({
              about: moduleName(gateway, naming),
              text: account,
            })),
            { about: own.books.elsewhere, text: accounts.elsewhere },
            { about: own.books.noted, text: accounts.noted },
            { about: own.books.fees, text: accounts.fees },
            { about: own.books.grants, text: accounts.grants },
          ],
    datev: (office) =>
      office === null
        ? []
        : [
            { about: own.books.consultant, text: `${office.consultant}` },
            { about: own.books.client, text: `${office.client}` },
            { about: own.books.yearBegins, text: format.monthName(office.yearBegins) },
          ],

    invoiceFormat: named(vocabulary.einvoiceFormat),
    companyRegistration: text,
    invoiceContact: text,
    invoicePhone: perhaps(format.phone),
    bankAccount: text,
    bankCode: text,
    untaxedCategory: named(own.untaxed),
    untaxedReason: translated,
    peppolId: perhaps(({ scheme, value }) => `${scheme}:${value}`),

    staffSecondStep: onOff,
    customerSecondStep: onOff,
    passwordLength: count,
    passwordHistory: count,
    askForLeaks: onOff,
    entryLinks: onOff,
    phonePin: onOff,
    staffReset: onOff,
    blockStaffAfter: count,
    blockStaffFor: minutes,
    trustedNetworks: each(IpNetwork.format),
    staffNetworks: each(IpNetwork.format),
    staffIdleMinutes: minutes,
    staffSessionHours: hours,
    customerIdleHours: hours,
    customerSessionDays: days,

    indexed: onOff,
    statistics: perhaps(({ _tag }) => nameOfStatistics[_tag]),
    statisticsAsks: onOff,
    ownScript: perhaps(({ name }) => name),
    websites: each(({ href }) => href),

    deleteActivitiesAfter: days,
    deleteMailsAfter: days,
    deleteAttachmentsAfter: days,
    deleteTicketsAfter: days,
    eraseAccountsAfter: perhaps(format.months),
    eraseLoneUsers: onOff,
  };
};

const lacking = (lines: ReadonlyArray<Line>, others: ReadonlyArray<Line>) =>
  Array.filter(lines, (one) => !Array.some(others, (other) => Equal.equals(other, one)));

/** Tells what a rule is set to. */
export const valueIn = (words: Wording, texts: StaffTexts, known: Known) => {
  const telling = tellingIn(words, texts, known);
  const tell = <Rule extends RuleName>(rule: Rule, value: SettingsForm[Rule]) => telling[rule](value);
  return (rule: RuleName, rules: SettingsForm) => tell(rule, rules[rule]);
};

/** Tells two values of the same rule. Where both have many lines, each has only those that the other lacks. */
export const comparisonIn = (words: Wording, texts: StaffTexts, known: Known) => {
  const valueOf = valueIn(words, texts, known);
  return (rule: RuleName, one: SettingsForm, other: SettingsForm) => {
    const [first, second] = [valueOf(rule, one), valueOf(rule, other)];
    const [left, right] = [lacking(first, second), lacking(second, first)];
    // Without a line of its own on either side only their order is another, or something that no line says.
    return Array.isReadonlyArrayEmpty(left) && Array.isReadonlyArrayEmpty(right)
      ? ([first, second] as const)
      : ([left, right] as const);
  };
};

export const RuleValue = <M>(h: Html.H<M>, lines: ReadonlyArray<Line>) =>
  Array.isReadonlyArrayEmpty(lines)
    ? h.span.class("faint").children("–")
    : h.div.class("rule-value").children(
        ...Array.map(lines, (one, index) =>
          h.div.key(`${index}`).children(
            ...("address" in one
              ? [WrittenAddress(h, { props: one })]
              : [
                  one.color !== undefined &&
                    h.svg
                      .class("swatch")
                      .attrs({ viewBox: "0 0 1 1", "aria-hidden": "true" })
                      .children(h.path.attrs({ fill: one.color, d: "M0 0h1v1H0z" })),
                  one.about !== undefined && h.span.class("faint").children(one.about),
                  Cut(h, one.text),
                ]),
          ),
        ),
      );
