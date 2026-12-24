/** What is set at each place of the settings now, in as few words as it takes to know whether to go there. */
import { Array, Number, Order, Predicate, String } from "effect";

import type { Wording } from "#components/Words";
import { nameOfStatistics } from "#domain/Others";
import { Renewed, type SettingsForm } from "#domain/Settings";
import type { SetupState } from "#domain/SetupState";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import type { Place } from "../../Navigation.ts";

/** What to say of each place, where there is anything to say. */
export type CurrentValues = Readonly<Partial<Record<Place["name"], string>>>;

/** How many days before a renewal is due the first invoice for one is made. */
const firstDay = ({ invoiceDaysBefore }: SettingsForm): number =>
  Array.max(
    Array.map(Renewed.literals, (what) => invoiceDaysBefore[what]),
    Order.Number,
  );

/** Until when something happens because an invoice is not paid. */
const lastDay = ({
  cancelInvoicesAfter,
  lateFee,
  overdueNoticeDays,
  suspendAfter,
  terminateAfter,
}: SettingsForm): number =>
  Array.reduce(
    Array.filter(
      [cancelInvoicesAfter, lateFee?.after, suspendAfter, terminateAfter, ...overdueNoticeDays],
      Predicate.isNotNullish,
    ),
    0,
    (last, day) => Number.max(last, day),
  );

/** Several things about a place, of which each says enough by itself. */
const together = (...facts: ReadonlyArray<string | null | undefined>) =>
  Array.join(Array.filter(Array.filter(facts, Predicate.isNotNullish), String.isNonEmpty), " · ");

export const currentValues = (
  { format, messages, naming }: Wording,
  { settings: { setting }, setup: own }: StaffTexts,
  rules: SettingsForm,
  state: SetupState,
): CurrentValues => {
  const { now } = own.hub;
  const { list, number } = format;
  const { vocabulary } = messages;
  const named = (modules: SetupState["gateways"]) => list(Array.map(modules, (one) => moduleName(one, naming)));
  const onOff = (isOn: boolean) => (isOn ? own.isOn : own.isOff);
  const noticeDays = [
    ...Array.map(rules.domainNoticesBefore, (day) => `−${number(day)}`),
    ...Array.map(rules.domainNoticesAfter, (day) => `+${number(day)}`),
  ];
  return {
    Connections: state.broken === 0 ? "" : own.hub.broken(format.count(state.broken)),
    Gateways: named(state.gateways),
    Registrars: named(state.registrars),
    AccessPoints: named(state.accessPoints),
    Authorities: named(state.authorities),
    MailAccounts: now.mail(number(state.mailboxes.read), number(state.mailboxes.sending)),
    Hooks: number(state.hooks),
    IdentityProviders: list(state.signInServices),

    company: together(rules.companyName, rules.companyAddress?.locality),
    accounts: own.registration[rules.registration],
    CustomFields: number(state.customFields),
    ...(state.staff === null
      ? {}
      : {
          Admins: number(state.staff.admins),
          Roles: number(state.staff.roles),
          ApiKeys: number(state.staff.keys),
        }),
    maintenance: rules.maintenance ? now.closed : now.open,

    look: together(rules.brandColor, own.look.corners[rules.brandCorners]),
    front: now.parts(format.count(rules.startParts.length)),
    frame: now.entries(format.count(rules.menu.length)),
    OwnWords: number(state.ownWords),
    documents: own.documents.paper[rules.documentPaper],
    web: together(
      rules.indexed ? now.listed : now.unlisted,
      rules.statistics === null ? null : nameOfStatistics[rules.statistics._tag],
    ),
    Website: number(rules.websites.length),

    flow: now.around(number(firstDay(rules)), number(lastDay(rules))),
    invoices: rules.invoiceNumbers.format,
    Numbers: list(state.numbers),
    Currencies: list(state.currencies),
    taxes: !rules.taxes ? now.untaxed : rules.taxInclusive ? now.included : now.added,
    TaxRules: number(state.taxRules),
    einvoicing: vocabulary.einvoiceFormat[rules.invoiceFormat],
    affiliates: onOff(rules.affiliates),
    books: onOff(rules.bookAccounts !== null),

    services: rules.checkNewCustomers
      ? setting.checkNewCustomers.label
      : rules.acceptPaidOrders
        ? setting.acceptPaidOrders.label
        : "",
    OrderLabels: number(state.orderLabels),
    domains: Array.isReadonlyArrayEmpty(noticeDays) ? "" : now.notices(list(noticeDays)),
    automation: format.hour(rules.dailyHour),
    projects: onOff(rules.projects),
    ProjectStatuses: number(state.projectStatuses),
    TaskLists: number(state.taskLists),

    security: rules.staffSecondStep ? now.required : now.optional,
    Blocks: number(state.blocks),
    MailDomains: number(state.mailDomains),
    Captcha: vocabulary.captchaKind[state.captcha],
    Applications: number(state.applications),
    Plugins: now.plugins(number(state.plugins.on), number(state.plugins.all)),

    support: rules.closeTicketsAfter === null ? now.stays : now.closes(format.count(rules.closeTicketsAfter)),
    Departments: number(state.departments),
    TicketStatuses: number(state.ticketStatuses),
    TicketRules: number(state.ticketRules),
    mails: state.sendsMails ? now.sending : now.notSending,
    MailTemplates: now.changed(format.count(state.templates.changed)),
    OwnTemplates: number(state.templates.own),
    MailFilters: number(state.mailFilters),
    content: vocabulary.readers[rules.networkReaders],

    Files: number(state.files),
    retention:
      rules.deleteAttachmentsAfter === null ? now.kept : now.attachments(format.days(rules.deleteAttachmentsAfter)),
  };
};
