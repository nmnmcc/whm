/** The business rules of the operator, one section at a time. */
import { Array, Match, Option, pipe, Predicate, Record, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { formatOptions, PeppolIdFields } from "#components/Electronic";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Lines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { dialled } from "#components/Phone";
import { blankAddress, languages, OwnZoneField } from "#components/Profile";
import { Head } from "#components/Record";
import { RegistrantFields } from "#components/Registrant";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import type { Charge } from "#domain/Charge";
import { Format, Untaxed } from "#domain/Electronic";
import { MachineAction } from "#domain/Modules";
import type { Currency } from "#domain/Money";
import { nameOfNetwork } from "#domain/Networks";
import { PanelPage } from "#domain/PanelLinks";
import { noNumber } from "#domain/Problem";
import {
  AccountNames,
  isGuarded,
  Renewed,
  type Section,
  sectionOf,
  type Settings as Rules,
  usualSeries,
} from "#domain/Settings";
import { ShareNetwork } from "#domain/Sharing";
import { AfterOrder, LockableField, ProfileField, ProjectPart, RegistrationMode, Restart } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { gatewayChoices } from "#localization/Cells";

import { blankMarkup, MarkupFields } from "../../MarkupFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { readersIn } from "../content/ArticleFields.ts";
import { DaysAheadFields } from "../DaysAheadFields.ts";
import { ListDepartments } from "../support/Desk.ts";
import { DueDates, Letterhead, TaxExample } from "./Consequences.ts";
import { documentFields, SampleDocument } from "./DocumentFields.ts";
import { frameFields, frontFields } from "./FrontFields.ts";
import { lookFields } from "./LookFields.ts";
import { LookFiles } from "./LookFiles.ts";
import { MailSending } from "./MailSending.ts";
import { GetSettings, GetSettingsDraft } from "./Parts.ts";
import {
  filled,
  identityFields,
  SafeguardsForm,
  DraftSafeguards,
  DraftSettings,
  saying,
  SectionForm,
  type Values,
} from "./SectionForm.ts";
import { webFields } from "./WebFields.ts";

type Accounts = NonNullable<Values["bookAccounts"]>;

/** The account for the money of one way. One that is left empty books as from elsewhere, and so is left out. */
const moneyOf = (accounts: Form.Cell<Accounts, Values>, gateway: string): Form.Cell<string, Values> => {
  const money = Form.at(accounts, "money");
  return {
    path: `${money.path}.${gateway}`,
    value: money.value[gateway] ?? "",
    set: (next) => money.set(next === "" ? Record.remove(money.value, gateway) : { ...money.value, [gateway]: next }),
  };
};

/** Accounts that nobody has entered yet. */
const blankAccounts: Accounts = {
  receivable: "",
  credit: "",
  revenue: [],
  untaxed: "",
  reverseCharge: "",
  tax: "",
  money: {},
  elsewhere: "",
  noted: "",
  fees: "",
  grants: "",
};
type Off = typeof Charge.Encoded;

/** A fee or a commission that nobody has thought about yet. */
const blank: Readonly<Record<Off["_tag"], Off>> = {
  Share: { _tag: "Share", rate: noNumber },
  Fixed: { _tag: "Fixed", amount: noNumber },
};

type Unit = keyof StaffTexts["setup"]["settings"]["units"];
type From = keyof StaffTexts["setup"]["settings"]["from"];

/** The sections with what is written and drawn. The others are lists of numbers, choices and switches. */
const written: ReadonlyArray<Section> = [
  "company",
  "look",
  "front",
  "frame",
  "web",
  "documents",
  "maintenance",
  "mails",
  "books",
  "einvoicing",
];

/** A section with more groups than these says first which ones it has. */
const few = 3;

const anchorOf = (group: string) => `group-${group}`;

/** The groups among the parts of a section. Each has its name as its key. */
const groupsAmong = <Name extends string>(names: ReadonlyArray<Name>, parts: ReadonlyArray<unknown>) =>
  Array.flatMap(parts, (part) =>
    Array.filter(names, (name) => Predicate.hasProperty(part, "elementKey") && part.elementKey === name),
  );

export const Settings = Html.component({
  name: "Settings",
  props: Schema.Struct({ route: StaffRoute.subset(["Settings"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    settings: { query: GetSettings, args: () => ({}) },
    draft: { query: GetSettingsDraft, args: () => ({}) },
    departments: { query: ListDepartments, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { settings: labels, setup, titles } = texts;
      const own = setup.settings;
      const { vocabulary } = words.messages;
      const { section } = h.props.route.params;
      const needed = AsyncResult.all({ draft: h.queries.draft, settings: h.queries.settings });
      const departments = Option.getOrElse(AsyncResult.value(h.queries.departments), () => []);
      const changes = Option.match(AsyncResult.value(h.queries.draft), {
        onNone: () => [],
        onSome: (draft) => draft.changes,
      });
      const savedHere = Array.findFirst(changes, ({ rule }) => sectionOf[rule] === section);

      const isWritten = Array.contains(written, section);
      const unitOf = (unit: Unit, value: number) => own.units[unit](words.format.count(value));

      /** The rules of the section, those that belong together in a group. */
      const groupsOf = (form: Fields.Parts<Values>, fields: Fields.Fields<never, Values>, currency: Currency) => {
        const { cell } = fields;
        const said = saying(texts);
        const group = <C extends View.Children<never>>(name: keyof typeof own.groups, ...children: C) =>
          fields
            .group(name, { label: own.groups[name] }, ...children)
            .attr("id", anchorOf(name))
            .key(name);
        const { affiliates, companyAddress, companyEmail, companyName, projects, renewAhead, taxes, untaxedCategory } =
          form.whole.value;

        /** A number of days or hours, and from when they are counted. */
        const counted = (
          counts: Form.Cell<number, Values>,
          unit: Unit,
          { from, label = own.when, hint }: Partial<Fields.Labelled> & { readonly from?: From } = {},
        ) =>
          fields.integer(counts, {
            label,
            hint: from === undefined ? hint : own.from[from],
            unit: unitOf(unit, counts.value),
          });

        /** The same for what can be switched off. */
        const possibly = (
          name:
            | "cancelInvoicesAfter"
            | "cancelOrdersAfter"
            | "closeTicketsAfter"
            | "deleteActivitiesAfter"
            | "deleteAttachmentsAfter"
            | "deleteMailsAfter"
            | "deleteTicketsAfter"
            | "eraseAccountsAfter"
            | "remindDaysBefore"
            | "remindQuotes"
            | "suspendAfter"
            | "terminateAfter",
          start: number,
          unit: Unit,
          from?: From,
        ) =>
          fields.switched(cell(name), { ...said(name), start }, (counts) =>
            counted(counts, unit, from === undefined ? {} : { from }),
          );

        /** A fee or a commission. */
        const charge = (cells: Form.Cell<Off, Values>) =>
          h.div.class("stack").children(
            fields.segments(
              {
                path: `${cells.path}._tag`,
                value: cells.value._tag,
                set: (kind) => cells.set(blank[kind]),
              },
              {
                label: own.kind,
                options: [
                  { value: "Share", label: own.share },
                  { value: "Fixed", label: own.fixed },
                ],
              },
            ),
            Match.valueTags(cells.value, {
              Share: (share) => fields.rate(Form.at({ ...cells, value: share }, "rate"), { label: own.rate }),
              Fixed: (fixed) =>
                fields.amount(Form.at({ ...cells, value: fixed }, "amount"), currency, { label: own.amount }),
            }),
          );

        const restarts = Array.map(Restart.literals, (value) => ({
          value,
          label: words.messages.vocabulary.restart[value],
        }));
        const format = (series: Form.Cell<Values["invoiceNumbers"], Values>) =>
          fields.text(Form.at(series, "format"), { label: own.format, hint: said("invoiceNumbers").hint });
        /** How documents are numbered that can do without numbers of their own. */
        const numbers = (
          name: "creditNoteNumbers" | "debitNoteNumbers" | "proformaNumbers",
          usual: Values["invoiceNumbers"],
          none: string,
        ) => {
          const { path, set, value } = cell(name);
          return [
            fields.optionalSelect(
              {
                path,
                value: value === null ? null : value.restarts,
                set: (chosen) => set(chosen === null ? null : { ...(value ?? usual), restarts: chosen }),
              },
              { ...said(name), none, options: restarts },
            ),
            value !== null && format({ path, set, value }),
          ];
        };
        const daysFor = cell("invoiceDaysFor");

        return {
          company: () => [
            group("identity", ...identityFields(h, words, texts, fields, visit.reading.region)),
            group(
              "place",
              OwnZoneField(h, words, fields, cell("timeZone"), said("timeZone")),
              fields.select(cell("language"), { ...said("language"), options: languages }),
            ),
            group(
              "pages",
              fields.optionalText(cell("termsUrl"), { ...said("termsUrl"), type: "url" }),
              fields.optionalText(cell("privacyUrl"), { ...said("privacyUrl"), type: "url" }),
            ),
          ],
          look: () => lookFields(h, texts, fields, form, said),
          front: () => frontFields(h, texts, fields, said),
          frame: () => frameFields(h, texts, fields, said),
          maintenance: () => [
            fields.checkbox(cell("maintenance"), said("maintenance")),
            group(
              "meanwhile",
              fields.translated(cell("maintenanceText"), { ...said("maintenanceText"), rows: 3 }),
              fields.optionalText(cell("maintenanceUrl"), { ...said("maintenanceUrl"), type: "url" }),
            ),
          ],
          web: () => webFields(texts, fields, said),
          documents: () => documentFields(texts, fields, said),
          invoices: () => [
            group(
              "numbers",
              fields.select(Form.at(cell("invoiceNumbers"), "restarts"), {
                label: said("invoiceNumbers").label,
                options: restarts,
              }),
              format(cell("invoiceNumbers")),
              ...numbers("proformaNumbers", usualSeries.proforma, own.noProforma),
              ...numbers("creditNoteNumbers", usualSeries.credit_note, own.withInvoices),
              ...numbers("debitNoteNumbers", usualSeries.debit_note, own.withInvoices),
              h.p(h.a.attr("href", StaffRoute.Numbers.href()).children(titles.Numbers)),
            ),
            group(
              "issue",
              counted(cell("invoiceDaysBefore"), "days", { ...said("invoiceDaysBefore"), from: "beforeDue" }),
              fields.checkbox(cell("billOnRegistrationDay"), said("billOnRegistrationDay")),
              // Most operators invoice every cycle alike. Days of their own are seen.
              Unfold(
                h,
                said("invoiceDaysFor").label,
                h.div.class("stack").children(
                  ...Array.map(Renewed.literals, (kind) => {
                    const days = Form.at(daysFor, kind);
                    return fields.optionalInteger(days, {
                      label: kind === "domains" ? titles.Domains : words.messages.vocabulary.cycle[kind],
                      none: own.asAbove,
                      unit: unitOf("days", days.value ?? noNumber),
                      hint: own.from.beforeDue,
                    });
                  }),
                ),
              ).attr("open", Array.some(Renewed.literals, (kind) => daysFor.value[kind] !== null) ? "" : undefined),
              fields.checkbox(cell("onlyOneUnpaid"), said("onlyOneUnpaid")),
              fields.checkbox(cell("groupLines"), said("groupLines")),
              fields.checkbox(cell("applyCredit"), said("applyCredit")),
            ),
            group(
              "collect",
              possibly("remindDaysBefore", 7, "days", "beforeDue"),
              possibly("remindQuotes", 3, "days", "beforeLast"),
              fields.checkbox(cell("renewAhead"), said("renewAhead")),
              renewAhead &&
                DaysAheadFields(words, fields, cell("renewAheadDays"), {
                  ...said("renewAheadDays"),
                  unit: (days) => unitOf("days", days),
                }),
              fields.checkbox(cell("jointPayments"), said("jointPayments")),
              fields.checkbox(cell("gatewayChoice"), said("gatewayChoice")),
            ),
            group(
              "kept",
              counted(cell("chargeDaysBefore"), "days", { ...said("chargeDaysBefore"), from: "beforeDue" }),
              fields.switched(cell("chargeAgain"), { ...said("chargeAgain"), start: { every: 3, times: 3 } }, (again) =>
                h.div
                  .class("stack")
                  .children(
                    counted(Form.at(again, "every"), "days", { label: own.againEvery }),
                    counted(Form.at(again, "times"), "times", { label: own.againTimes }),
                  ),
              ),
              fields.checkbox(cell("payMethodsRemovable"), said("payMethodsRemovable")),
              fields.switched(cell("endingNoticeDay"), { label: said("endingNoticeDay").label, start: 1 }, (day) =>
                fields.integer(day, { label: own.dayOfMonth, hint: said("endingNoticeDay").hint }),
              ),
              fields.checkbox(cell("keepExpiredMethods"), said("keepExpiredMethods")),
            ),
            group(
              "late",
              fields.integers(cell("overdueNoticeDays"), {
                ...said("overdueNoticeDays"),
                none: setup.never,
                // It stands behind several numbers.
                unit: unitOf("days", noNumber),
              }),
              fields.switched(
                cell("lateFee"),
                { ...said("lateFee"), start: { after: noNumber, fee: blank.Share, minimum: null } },
                (fee) =>
                  h.div.class("stack").children(
                    charge(Form.at(fee, "fee")),
                    // A share of a small invoice may be less than what it costs to ask for it.
                    fee.value.fee._tag === "Share" &&
                      fields.optionalAmount(Form.at(fee, "minimum"), currency, {
                        label: own.lateFeeMinimum,
                        hint: own.lateFeeMinimumHint,
                      }),
                    counted(Form.at(fee, "after"), "days", { from: "afterDue" }),
                  ),
              ),
              possibly("cancelInvoicesAfter", 30, "days", "afterDue"),
            ),
            group(
              "credit",
              fields.optionalAmount(cell("creditMinimum"), currency, said("creditMinimum")),
              fields.optionalAmount(cell("creditMaximum"), currency, said("creditMaximum")),
              fields.optionalAmount(cell("creditLimit"), currency, said("creditLimit")),
              fields.checkbox(cell("creditNeedsOrder"), said("creditNeedsOrder")),
            ),
          ],
          services: () => [
            group(
              "orders",
              fields.checkbox(cell("acceptPaidOrders"), said("acceptPaidOrders")),
              fields.checkbox(cell("checkNewCustomers"), said("checkNewCustomers")),
              fields.select(cell("afterOrder"), {
                ...said("afterOrder"),
                options: Array.map(AfterOrder.literals, (value) => ({ value, label: own.afterOrder[value] })),
              }),
              fields.checkbox(cell("mailFirstInvoice"), said("mailFirstInvoice")),
              counted(cell("firstInvoiceDays"), "days", said("firstInvoiceDays")),
              possibly("cancelOrdersAfter", 14, "days", "afterDue"),
              fields.optionalSelect(cell("handWork"), {
                ...said("handWork"),
                options: Array.map(departments, ({ id, name }) => ({ value: id, label: words.translate(name) })),
              }),
            ),
            group(
              "accounts",
              fields.radios(cell("accountNames"), {
                ...said("accountNames"),
                options: Array.map(AccountNames.literals, (value) => ({ value, label: own.accountNames[value] })),
              }),
              fields.integer(cell("panelPasswordLength"), said("panelPasswordLength")),
              fields.checkbox(cell("panelPasswordSigns"), said("panelPasswordSigns")),
            ),
            group(
              "unpaid",
              possibly("suspendAfter", 3, "days", "afterDue"),
              fields.checkbox(cell("unsuspendWhenPaid"), said("unsuspendWhenPaid")),
              possibly("terminateAfter", 30, "days", "afterDue"),
            ),
            group(
              "customers",
              fields.checkbox(cell("cancellation"), said("cancellation")),
              fields.checkbox(cell("creditDowngrades"), said("creditDowngrades")),
              fields.checks(cell("customerActions"), {
                ...said("customerActions"),
                options: Array.map(MachineAction.literals, (value) => ({
                  value,
                  label: words.messages.vocabulary.machineAction[value],
                })),
              }),
            ),
            group(
              "panel",
              fields.entries(cell("panelLinks"), {
                ...said("panelLinks"),
                add: own.addPanelLink,
                blank: { page: "invoices", name: {} },
                isOrdered: true,
                entry: (link) =>
                  h.div.class("stack").children(
                    fields.select(Form.at(link, "page"), {
                      label: own.panelPage,
                      options: Array.map(PanelPage.literals, (value) => ({
                        value,
                        label: vocabulary.panelPage[value],
                      })),
                    }),
                    fields.translated(Form.at(link, "name"), { label: own.panelName, hint: own.panelNameHint }),
                  ),
              }),
            ),
          ],
          domains: () => [
            group(
              "expiry",
              fields.integers(cell("domainNoticesBefore"), {
                ...said("domainNoticesBefore"),
                none: setup.never,
                unit: unitOf("days", noNumber),
              }),
              fields.integers(cell("domainNoticesAfter"), {
                ...said("domainNoticesAfter"),
                none: setup.never,
                unit: unitOf("days", noNumber),
              }),
              counted(cell("domainsDueBefore"), "days", { ...said("domainsDueBefore"), from: "beforeExpiry" }),
              fields.checkbox(cell("lateRenewals"), said("lateRenewals")),
            ),
            group(
              "registrars",
              counted(cell("syncDomainsEvery"), "hours", said("syncDomainsEvery")),
              counted(cell("syncComingEvery"), "hours", said("syncComingEvery")),
              fields.checkbox(cell("followRegistrars"), said("followRegistrars")),
              fields.lines(cell("nameservers"), { ...said("nameservers"), rows: 3 }),
              fields.switched(
                cell("domainContact"),
                {
                  ...said("domainContact"),
                  // Most operators look after the domains as a company.
                  start: {
                    givenName: "",
                    familyName: "",
                    organization: companyName,
                    email: companyEmail ?? "",
                    phone: "",
                    address: companyAddress ?? blankAddress(visit.reading.region),
                  },
                },
                (contact) => RegistrantFields(h, words, fields, contact),
              ),
            ),
            group(
              "customers",
              fields.checkbox(cell("customersRelease"), said("customersRelease")),
              fields.checkbox(cell("customersRemove"), said("customersRemove")),
            ),
            group(
              "names",
              fields.lines(cell("spotlight"), { ...said("spotlight"), rows: 4 }),
              fields.integer(cell("suggestions"), said("suggestions")),
              fields.lines(cell("suggestedExtensions"), { ...said("suggestedExtensions"), rows: 4 }),
              fields.checkbox(cell("internationalNames"), said("internationalNames")),
              fields.switched(
                cell("premiumDomains"),
                { ...said("premiumDomains"), start: { ranges: [], beyond: blankMarkup } },
                (premium) =>
                  h.div.class("stack").children(
                    fields.entries(Form.at(premium, "ranges"), {
                      label: own.ranges,
                      add: own.addRange,
                      blank: { below: noNumber, markup: blankMarkup },
                      entry: (range) =>
                        h.div
                          .class("stack")
                          .children(
                            fields.amount(Form.at(range, "below"), currency, { label: own.below }),
                            ...MarkupFields(fields, texts, Form.at(range, "markup"), currency),
                          ),
                    }),
                    ...MarkupFields(fields, texts, Form.at(premium, "beyond"), currency, own.beyond),
                  ),
              ),
            ),
          ],
          taxes: () => [
            fields.checkbox(cell("taxes"), said("taxes")),
            // The others say how taxes are charged.
            ...(taxes
              ? [
                  group(
                    "sums",
                    fields.checkbox(cell("taxInclusive"), said("taxInclusive")),
                    fields.checkbox(cell("taxCompound"), said("taxCompound")),
                    fields.checkbox(cell("taxPerLine"), said("taxPerLine")),
                  ),
                  group(
                    "taxed",
                    fields.checkbox(cell("taxDomains"), said("taxDomains")),
                    fields.checkbox(cell("taxLateFees"), said("taxLateFees")),
                    fields.checkbox(cell("taxWrittenLines"), said("taxWrittenLines")),
                  ),
                ]
              : []),
          ],
          einvoicing: () => [
            group(
              "receiving",
              fields.select(cell("invoiceFormat"), {
                ...said("invoiceFormat"),
                options: formatOptions(words, Format.literals),
              }),
            ),
            group(
              "seller",
              fields.text(cell("companyRegistration"), said("companyRegistration")),
              fields.text(cell("invoiceContact"), said("invoiceContact")),
              fields.optionalText(cell("invoicePhone"), {
                ...said("invoicePhone"),
                ...dialled(words, cell("invoicePhone").value, companyAddress),
              }),
              PeppolIdFields(h, words, fields, cell("peppolId"), said("peppolId")),
            ),
            group(
              "paying",
              fields.text(cell("bankAccount"), said("bankAccount")),
              fields.text(cell("bankCode"), said("bankCode")),
            ),
            group(
              "untaxed",
              fields.optionalSelect(cell("untaxedCategory"), {
                ...said("untaxedCategory"),
                none: own.untaxedNone,
                options: Array.map(Untaxed.literals, (value) => ({ value, label: own.untaxed[value] })),
              }),
              // A line taxed at zero names no reason, as the standard forbids one there.
              (untaxedCategory === "E" || untaxedCategory === "O") &&
                fields.translated(cell("untaxedReason"), said("untaxedReason")),
            ),
          ],
          security: () => [
            group(
              "signIn",
              fields.checkbox(cell("staffSecondStep"), said("staffSecondStep")),
              fields.checkbox(cell("customerSecondStep"), said("customerSecondStep")),
              fields.checkbox(cell("entryLinks"), said("entryLinks")),
              fields.checkbox(cell("phonePin"), said("phonePin")),
              fields.checkbox(cell("staffReset"), said("staffReset")),
              fields.lines(cell("staffNetworks"), said("staffNetworks")),
              fields.integer(cell("staffIdleMinutes"), said("staffIdleMinutes")),
              fields.integer(cell("staffSessionHours"), said("staffSessionHours")),
              fields.integer(cell("customerIdleHours"), said("customerIdleHours")),
              fields.integer(cell("customerSessionDays"), said("customerSessionDays")),
            ),
            group(
              "passwords",
              fields.integer(cell("passwordLength"), said("passwordLength")),
              fields.integer(cell("passwordHistory"), said("passwordHistory")),
              fields.checkbox(cell("askForLeaks"), said("askForLeaks")),
            ),
            group(
              "pauses",
              fields.optionalInteger(cell("blockStaffAfter"), { ...said("blockStaffAfter"), none: setup.never }),
              fields.integer(cell("blockStaffFor"), said("blockStaffFor")),
              fields.lines(cell("trustedNetworks"), said("trustedNetworks")),
            ),
            h.p(h.a.attr("href", StaffRoute.Blocks.href()).children(titles.Blocks)),
            h.p(h.a.attr("href", StaffRoute.Captcha.href()).children(titles.Captcha)),
          ],
          accounts: () => [
            group(
              "signUp",
              fields.select(cell("registration"), {
                ...said("registration"),
                options: Array.map(RegistrationMode.literals, (value) => ({ value, label: setup.registration[value] })),
              }),
              fields.checkbox(cell("verifyEmail"), said("verifyEmail")),
              fields.checks(cell("requiredFields"), {
                ...said("requiredFields"),
                options: Array.map(ProfileField.literals, (value) => ({
                  value,
                  label: vocabulary.profileField[value],
                })),
              }),
              fields.checkbox(cell("askForConsent"), said("askForConsent")),
              fields.translated(cell("consentText"), said("consentText")),
            ),
            group(
              "profile",
              fields.checks(cell("lockedFields"), {
                ...said("lockedFields"),
                options: Array.map(LockableField.literals, (value) => ({
                  value,
                  label: vocabulary.profileField[value],
                })),
              }),
              fields.checkbox(cell("chooseMails"), said("chooseMails")),
            ),
            h.p(h.a.attr("href", StaffRoute.MailDomains.href()).children(titles.MailDomains)),
            group("inactive", fields.optionalInteger(cell("restAfter"), { ...said("restAfter"), none: setup.never })),
          ],
          affiliates: () => [
            fields.checkbox(cell("affiliates"), said("affiliates")),
            ...(affiliates
              ? [
                  fields.group("commission", said("commission"), charge(cell("commission"))),
                  group(
                    "payout",
                    counted(cell("commissionMaturesAfter"), "days", said("commissionMaturesAfter")),
                    fields.amount(cell("minimumPayout"), currency, said("minimumPayout")),
                  ),
                ]
              : []),
          ],
          support: () => [
            group(
              "tickets",
              possibly("closeTicketsAfter", 72, "hours", "silent"),
              fields.text(cell("ticketNumbers"), said("ticketNumbers")),
              fields.checkbox(cell("keepPlaceInQueue"), said("keepPlaceInQueue")),
              fields.checkbox(cell("latestMessageFirst"), said("latestMessageFirst")),
              fields.checkbox(cell("reopenByMail"), said("reopenByMail")),
              fields.checkbox(cell("copiesByMail"), said("copiesByMail")),
            ),
            group(
              "files",
              fields.series(
                cell("attachmentTypes"),
                // Some write the extension without its dot.
                {
                  show: (type) => type,
                  read: (typed) => `.${pipe(typed, String.replace(/^\./, ""), String.toLowerCase)}`,
                },
                said("attachmentTypes"),
              ),
              fields.integer(cell("attachmentMegabytes"), { ...said("attachmentMegabytes"), unit: own.megabytes }),
            ),
          ],
          projects: () => [
            fields.checkbox(cell("projects"), said("projects")),
            ...(projects
              ? [
                  fields.optionalAmount(cell("projectRate"), currency, said("projectRate")),
                  fields.switched(cell("projectsShown"), { ...said("projectsShown"), start: [] }, (parts) =>
                    fields.checks(parts, {
                      label: own.projectParts,
                      options: Array.map(ProjectPart.literals, (value) => ({
                        value,
                        label: words.messages.vocabulary.projectPart[value],
                      })),
                    }),
                  ),
                ]
              : []),
          ],
          content: () => [
            group(
              "published",
              fields.select(cell("networkReaders"), { ...said("networkReaders"), options: readersIn(words) }),
              fields.checks(cell("shareOn"), {
                ...said("shareOn"),
                options: Array.map(ShareNetwork.literals, (value) => ({ value, label: nameOfNetwork(value) })),
              }),
            ),
            group(
              "downloads",
              fields.integer(cell("downloadMegabytes"), { ...said("downloadMegabytes"), unit: own.megabytes }),
            ),
          ],
          mails: () => [
            group(
              "sending",
              fields.text(cell("staffSender"), said("staffSender")),
              fields.optionalText(cell("copyOfAll"), { ...said("copyOfAll"), type: "email" }),
            ),
            group(
              "around",
              fields.translated(cell("mailHeader"), { ...said("mailHeader"), rows: 3 }),
              fields.translated(cell("mailSignature"), { ...said("mailSignature"), rows: 3 }),
              fields.translated(cell("mailFooter"), { ...said("mailFooter"), rows: 3 }),
            ),
          ],
          automation: () => [
            group(
              "daily",
              fields.select(
                {
                  path: "dailyHour",
                  value: `${form.whole.value.dailyHour}`,
                  set: (hour) => ({ ...form.whole.value, dailyHour: Number(hour) }),
                },
                {
                  ...said("dailyHour"),
                  options: Array.map(Array.range(0, 23), (hour) => ({
                    value: `${hour}`,
                    label: words.format.hour(hour),
                  })),
                },
              ),
            ),
            group("rates", fields.checkbox(cell("pricesFollowRates"), said("pricesFollowRates"))),
            group(
              "logs",
              counted(cell("keepModuleLogs"), "days", said("keepModuleLogs")),
              counted(cell("keepIncomingMails"), "days", said("keepIncomingMails")),
            ),
            group(
              "outside",
              fields.checkbox(cell("watchServers"), said("watchServers")),
              fields.checkbox(cell("lookAtDomains"), said("lookAtDomains")),
              fields.checkbox(cell("askForReleases"), said("askForReleases")),
              fields.checkbox(cell("ratesDaily"), said("ratesDaily")),
            ),
          ],
          retention: () => [
            group(
              "deleting",
              possibly("deleteActivitiesAfter", 365, "days"),
              possibly("deleteMailsAfter", 365, "days"),
              possibly("deleteAttachmentsAfter", 365, "days"),
              possibly("deleteTicketsAfter", 365, "days"),
              possibly("eraseAccountsAfter", 120, "months", "afterPaid"),
              fields.checkbox(cell("eraseLoneUsers"), said("eraseLoneUsers")),
            ),
          ],
          books: () => {
            const ownBooks = own.books;
            const account = (
              accounts: Form.Cell<Accounts, Values>,
              name: Exclude<keyof Accounts, "money" | "revenue">,
            ) => fields.text(Form.at(accounts, name), { label: ownBooks[name] });
            return [
              fields.switched(cell("bookAccounts"), { ...said("bookAccounts"), start: blankAccounts }, (accounts) =>
                h.div.class("stack stack-l").children(
                  fields.group(
                    "owed",
                    { label: ownBooks.groups.owed },
                    account(accounts, "receivable"),
                    account(accounts, "credit"),
                    account(accounts, "grants"),
                  ),
                  fields.group(
                    "revenue",
                    { label: ownBooks.groups.revenue },
                    fields.entries(Form.at(accounts, "revenue"), {
                      label: ownBooks.revenue,
                      add: ownBooks.addRate,
                      blank: { rate: noNumber, account: "" },
                      entry: (revenue) =>
                        h.div
                          .class("columns")
                          .children(
                            fields.rate(Form.at(revenue, "rate"), { label: ownBooks.rate }),
                            fields.text(Form.at(revenue, "account"), { label: ownBooks.account }),
                          ),
                    }),
                    account(accounts, "untaxed"),
                    account(accounts, "reverseCharge"),
                    account(accounts, "tax"),
                  ),
                  fields.group(
                    "money",
                    { label: ownBooks.groups.money },
                    ...Array.map(gatewayChoices(words.naming), ({ label, value: gateway }) =>
                      fields.text(moneyOf(accounts, gateway), { label }),
                    ),
                    account(accounts, "elsewhere"),
                    account(accounts, "noted"),
                    account(accounts, "fees"),
                  ),
                ),
              ),
              fields.switched(
                cell("datev"),
                { ...said("datev"), start: { consultant: noNumber, client: noNumber, yearBegins: 1 } },
                (datev) =>
                  h.div.class("stack").children(
                    fields.integer(Form.at(datev, "consultant"), { label: ownBooks.consultant }),
                    fields.integer(Form.at(datev, "client"), { label: ownBooks.client }),
                    fields.select(
                      {
                        path: `${datev.path}.yearBegins`,
                        value: `${datev.value.yearBegins}`,
                        set: (month) => datev.set({ ...datev.value, yearBegins: Number(month) }),
                      },
                      {
                        label: ownBooks.yearBegins,
                        options: Array.map(Array.range(1, 12), (month) => ({
                          value: `${month}`,
                          label: words.format.monthName(month),
                        })),
                      },
                    ),
                  ),
              ),
            ];
          },
        }[section]();
      };

      /** What the rules lead to, beside them. */
      const besides = (values: Values, { companyAddress }: Pick<Rules, "companyAddress">, currency: Currency) =>
        Match.value(section).pipe(
          Match.when("company", () => Letterhead(h, texts, values)),
          Match.when("invoices", () => DueDates(h, words, texts, values, "services")),
          Match.when("services", () => DueDates(h, words, texts, values, "invoices")),
          Match.when("taxes", () =>
            h.aside.class("card stack stays").children(
              values.taxes &&
                companyAddress !== null &&
                TaxExample(h, {
                  props: {
                    home: companyAddress,
                    currency,
                    ...Struct.pick(values, ["taxCompound", "taxInclusive", "taxPerLine"]),
                  },
                }),
              Lines(
                h,
                own.also,
                Array.map(["TaxRules", "Authorities"] as const, (tag) => ({
                  key: tag,
                  name: titles[tag],
                  href: StaffRoute[tag].href(),
                })),
              ),
            ),
          ),
          Match.orElse(() => null),
        );

      return Page(h, {
        props: { title: labels.section[section] },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              about: Option.match(savedHere, {
                onNone: () => null,
                onSome: ({ changedAt }) => setup.versions.savedAt(words.format.instant(changedAt)),
              }),
              actions: [
                Array.isReadonlyArrayNonEmpty(changes) &&
                  LinkButton(h, {
                    label: setup.versions.publish(words.format.count(changes.length)),
                    href: StaffRoute.SettingsDraft.href(),
                    look: "main",
                  }),
              ],
            }),
            Loaded(h, words, needed, ({ draft: { rules }, settings }) => {
              const now = { ...settings, ...rules };
              return h.div.class("stack stack-l").children(
                section === "mails" && MailSending(h, {}),
                // The first one is the default one, in which the operator thinks.
                Option.match(Array.head(visit.site.currencies), {
                  onNone: () => null,
                  onSome: (currency) =>
                    (isGuarded(section) ? SafeguardsForm : SectionForm)(h, {
                      key: section,
                      props: { subject: { section }, initial: filled(now) },
                      view: (form) => {
                        const fields = Fields.of(h, words, form, isWritten ? "pairs" : "rows");
                        const aside = besides(form.whole.value, now, currency);
                        const parts = groupsOf(form, fields, currency);
                        const groups = groupsAmong(Struct.keys(own.groups), parts);
                        return h.div.class("stack").children(
                          groups.length > few &&
                            h.nav
                              .class("views")
                              .attr("aria-label", own.contents)
                              .children(
                                ...Array.map(groups, (name) =>
                                  h.a
                                    .key(name)
                                    .attr("href", `#${anchorOf(name)}`)
                                    .children(own.groups[name]),
                                ),
                              ),
                          h.div
                            .class(aside === null ? "" : isWritten ? "beside" : "stack")
                            .children(fields.sheet(...parts, fields.save()), aside),
                        );
                      },
                    }),
                }),
                section === "look" && LookFiles(h, {}),
                section === "documents" && SampleDocument(h, texts, visit.site, words.language),
              );
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetSettings.layer,
      GetSettingsDraft.layer,
      DraftSettings.layer,
      DraftSafeguards.layer,
      ListDepartments.layer,
    ]),
  );
