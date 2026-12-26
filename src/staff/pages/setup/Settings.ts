/** The business rules of the operator, one section at a time. */
import { Array, Option, pipe, Predicate, Record, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { blankAddress, OptionalCountryField } from "#components/Address";
import { formatOptions, PeppolIdFields } from "#components/Electronic";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { dialled } from "#components/Phone";
import { languages, OwnZoneField } from "#components/Profile";
import { RegistrantFields } from "#components/Registrant";
import { Words } from "#components/Words";
import { LimitedTask } from "#domain/DailyWork";
import { DomainRules } from "#domain/DomainDays";
import { Format, Untaxed } from "#domain/Electronic";
import { MachineAction } from "#domain/Modules";
import type { Currency } from "#domain/Money";
import { nameOfNetwork } from "#domain/Networks";
import * as Outgoing from "#domain/Outgoing";
import { PanelPage } from "#domain/PanelLinks";
import { DocumentTrial, type PreviewPage } from "#domain/Preview";
import { noNumber } from "#domain/Problem";
import type { SecondStepShares } from "#domain/SecondSteps";
import { AccountNames, isGuarded, RulesPage } from "#domain/Settings";
import { ShareNetwork } from "#domain/Sharing";
import { OutdatedText, ProjectPart, RegistrationMode } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { gatewayChoices } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { blankMarkup, MarkupFields } from "../../MarkupFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { readersIn } from "../content/ArticleFields.ts";
import { DaysAheadFields } from "../DaysAheadFields.ts";
import { ListDepartments } from "../support/Desk.ts";
import { ChargeFields } from "./ChargeFields.ts";
import { ConsentPreview } from "./ConsentPreview.ts";
import { Letterhead } from "./Consequences.ts";
import { DailyFigures } from "./DailyFigures.ts";
import { documentFields } from "./DocumentFields.ts";
import { DocumentPreview } from "./DocumentPreview.ts";
import { DomainTimeline } from "./DomainTimeline.ts";
import { EinvoiceFormats } from "./EinvoiceFormats.ts";
import { ListFields } from "./FieldForm.ts";
import { chosenIn, lookFields } from "./LookFields.ts";
import { LookFiles } from "./LookFiles.ts";
import { MailSending } from "./MailSending.ts";
import { GetSettings, GetSettingsDraft, GetSetupState } from "./Parts.ts";
import { RetentionFigures, RetentionTable } from "./RetentionTable.ts";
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
import { SectionHead } from "./SectionHead.ts";
import { SignUpTable } from "./SignUpTable.ts";
import { SitePreview } from "./SitePreview.ts";
import { webFields } from "./WebFields.ts";

class GetSecondSteps extends UiHttpApi.QueryService<GetSecondSteps>()("staff/GetSecondSteps", {
  ...queries,
  group: "setup",
  endpoint: "secondSteps",
}) {}
class GetRetention extends UiHttpApi.QueryService<GetRetention>()("staff/GetRetention", {
  ...queries,
  group: "setup",
  endpoint: "retention",
}) {}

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

/** The buyers for whose revenue an account is. One for all others has no country. */
const countryOf = (revenue: Form.Cell<Accounts["revenue"][number], Values>): Form.Cell<string | null, Values> => {
  const { path, set, value = null } = Form.at(revenue, "country");
  return { path, value, set: (next) => set(next ?? undefined) };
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
type Unit = keyof StaffTexts["setup"]["settings"]["units"];
type From = keyof StaffTexts["setup"]["settings"]["from"];

/** What happens to an unpaid invoice on which day has a page of its own. */
const Listed = Schema.Literals(Array.filter(RulesPage.literals, (section) => section !== "flow"));

/** The sections with what is written and drawn. The others are lists of numbers, choices and switches. */
const written: ReadonlyArray<RulesPage> = ["company", "look", "web", "documents", "mails", "books"];

/** What is shown of the pages for customers beside the rules about them. */
const shownBeside: { readonly [Page in RulesPage]?: Array.NonEmptyReadonlyArray<PreviewPage> } = {
  look: ["home", "store", "signIn", "mail"],
  accounts: ["signUp"],
};

/** How documents look by what a form says, if it can be read. */
const triedIn = Schema.decodeOption(DocumentTrial.fields.rules);

/** The rules for the days around the expiry of a domain, by what a form says. */
const daysIn = Schema.decodeOption(DomainRules);

/** A section with more groups than these says first which ones it has. */
const few = 3;

const hostOf = (address: string): string => new URL(address).host;

const anchorOf = (group: string) => `group-${group}`;

/** The groups among the parts of a section. Each has its name as its key. */
const groupsAmong = <Name extends string>(names: ReadonlyArray<Name>, parts: ReadonlyArray<unknown>) =>
  Array.flatMap(parts, (part) =>
    Array.filter(names, (name) => Predicate.hasProperty(part, "elementKey") && part.elementKey === name),
  );

export const Settings = Html.component({
  name: "Settings",
  props: Schema.Struct({ section: Listed }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    settings: { query: GetSettings, args: () => ({}) },
    draft: { query: GetSettingsDraft, args: () => ({}) },
    state: { query: GetSetupState, args: ({ props }) => (props.section === "features" ? {} : undefined) },
    custom: {
      query: ListFields,
      args: ({ props }) => (props.section === "accounts" ? { query: {} } : undefined),
    },
    secondSteps: { query: GetSecondSteps, args: ({ props }) => (props.section === "security" ? {} : undefined) },
    retention: { query: GetRetention, args: ({ props }) => (props.section === "retention" ? {} : undefined) },
    departments: { query: ListDepartments, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { settings: labels, setup } = texts;
      const own = setup.settings;
      const { vocabulary } = words.messages;
      const { section } = h.props;
      const needed = AsyncResult.all({ draft: h.queries.draft, settings: h.queries.settings });
      const departments = Option.getOrElse(AsyncResult.value(h.queries.departments), () => []);
      const kept = AsyncResult.value(h.queries.retention);
      const used = Option.match(AsyncResult.value(h.queries.state), {
        onNone: () => ({ affiliates: null, projects: null }),
        onSome: ({ affiliates, projects }) => ({
          affiliates: own.use.affiliates(words.format.count(affiliates)),
          projects: own.use.projects(words.format.count(projects)),
        }),
      });
      /** How many have a second step before it is demanded of all. */
      const having = (whose: keyof SecondStepShares) =>
        Option.getOrUndefined(
          Option.map(AsyncResult.value(h.queries.secondSteps), ({ [whose]: { all, some } }) =>
            own.secondSteps(words.format.number(some), words.format.number(all)),
          ),
        );
      const custom = Array.filter(
        Option.getOrElse(AsyncResult.value(h.queries.custom), () => []),
        ({ enabled, owner }) => enabled && owner._tag === "Customers",
      );
      const departmentChoices = Array.map(departments, ({ id, name }) => ({ value: id, label: words.translate(name) }));
      const changes = Option.match(AsyncResult.value(h.queries.draft), {
        onNone: () => [],
        onSome: (draft) => draft.changes,
      });
      const isWritten = Array.contains(written, section);
      const unitOf = (unit: Unit, value: number) => own.units[unit](words.format.count(value));

      /** The rules of the section, those that belong together in a group. */
      const groupsOf = (
        form: Fields.Parts<Values>,
        fields: Fields.Fields<never, Values>,
        currency: Currency,
        published: Values,
      ) => {
        const { cell } = fields;
        const said = saying(texts);
        const group = <C extends View.Children<never>>(name: keyof typeof own.groups, ...children: C) =>
          fields
            .group(name, { label: own.groups[name] }, ...children)
            .attr("id", anchorOf(name))
            .key(name);
        const { affiliates, companyAddress, companyEmail, companyName, projects, renewAhead, untaxedCategory } =
          form.whole.value;

        /** Something that can be done without: its name, how much it is used, and its switch. What it needs stands below. */
        const feature = (name: "affiliates" | "projects", use: string | null) => {
          const { path, set, value } = cell(name);
          const { label } = said(name);
          return h.section
            .class("card stack")
            .key(name)
            .children(
              h.div
                .class("row-apart")
                .children(
                  h.h2(label),
                  fields.rowSwitch(
                    { path, value: value ? true : null, set: (isOn) => set(isOn !== null) },
                    { label, start: true },
                  ),
                ),
              use !== null && h.p.class("faint").children(use),
            );
        };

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
            | "cancelOrdersAfter"
            | "closeTicketsAfter"
            | "postponeDays"
            | "remindLastDay"
            | "remindQuotes"
            | "transferDays",
          start: number,
          unit: Unit,
          from?: From,
        ) =>
          fields.switched(cell(name), { ...said(name), start }, (counts) =>
            counted(counts, unit, from === undefined ? {} : { from }),
          );

        return {
          company: () => {
            const { taxId, ...identity } = identityFields(h, words, texts, fields, visit.reading.region);
            return [
              group(
                "identity",
                identity.name,
                identity.email,
                identity.address,
                OwnZoneField(h, words, fields, cell("timeZone"), said("timeZone")),
                fields.select(cell("language"), { ...said("language"), options: languages }),
              ),
              group(
                "registration",
                taxId,
                fields.text(cell("companyRegistration"), said("companyRegistration")),
                fields.text(cell("invoiceContact"), said("invoiceContact")),
                fields.optionalText(cell("invoicePhone"), {
                  ...said("invoicePhone"),
                  ...dialled(words, cell("invoicePhone").value, companyAddress),
                }),
              ),
              group(
                "bank",
                fields.text(cell("bankAccount"), said("bankAccount")),
                fields.text(cell("bankCode"), said("bankCode")),
                fields.text(cell("bankAccountHolder"), said("bankAccountHolder")),
              ),
            ];
          },
          look: () => lookFields(h, words, texts, fields, form, said, published.brandColor),

          web: () => webFields(texts, fields, said),
          documents: () => documentFields(texts, fields, said),
          invoices: () => [
            group(
              "issue",
              fields.checkbox(cell("billOnRegistrationDay"), said("billOnRegistrationDay")),
              fields.checkbox(cell("onlyOneUnpaid"), said("onlyOneUnpaid")),
              fields.checkbox(cell("groupLines"), said("groupLines")),
              fields.checkbox(cell("applyCredit"), said("applyCredit")),
            ),
            group(
              "collect",
              possibly("remindQuotes", 3, "days", "beforeLast"),
              fields.checkbox(cell("renewAhead"), said("renewAhead")),
              renewAhead &&
                DaysAheadFields(words, fields, cell("renewAheadDays"), {
                  ...said("renewAheadDays"),
                  unit: (days) => unitOf("days", days),
                }),
              fields.checkbox(cell("jointPayments"), said("jointPayments")),
              possibly("transferDays", 7, "days"),
              possibly("postponeDays", 7, "days", "afterDue"),
              Array.isReadonlyArrayNonEmpty(departments) &&
                fields.switched(
                  cell("objections"),
                  { ...said("objections"), start: { departmentId: departments[0].id, days: 7 } },
                  (taken) =>
                    h.div.class("form form-pairs").children(
                      fields.select(Form.at(taken, "departmentId"), {
                        label: texts.support.tickets.department,
                        options: departmentChoices,
                      }),
                      counted(Form.at(taken, "days"), "days", { label: own.objectionDays }),
                    ),
                ),
              fields.checkbox(cell("gatewayChoice"), said("gatewayChoice")),
            ),
            group(
              "kept",
              fields.checkbox(cell("payMethodsRemovable"), said("payMethodsRemovable")),
              fields.switched(cell("endingNoticeDay"), { label: said("endingNoticeDay").label, start: 1 }, (day) =>
                fields.integer(day, { label: own.dayOfMonth, hint: said("endingNoticeDay").hint }),
              ),
              fields.checkbox(cell("keepExpiredMethods"), said("keepExpiredMethods")),
            ),
            group(
              "credit",
              fields.optionalAmount(cell("creditMinimum"), currency, said("creditMinimum")),
              fields.optionalAmount(cell("creditMaximum"), currency, said("creditMaximum")),
              fields.optionalAmount(cell("creditLimit"), currency, said("creditLimit")),
              fields.entries(cell("creditSteps"), {
                ...said("creditSteps"),
                add: own.addAmount,
                blank: noNumber,
                isOrdered: true,
                entry: (step) => fields.amount(step, currency, { label: words.messages.document.amount }),
              }),
              fields.checkbox(cell("creditNeedsOrder"), said("creditNeedsOrder")),
              fields.checkbox(cell("creditToBank"), said("creditToBank")),
            ),
          ],
          services: () => [
            group(
              "orders",
              fields.checkbox(cell("acceptPaidOrders"), said("acceptPaidOrders")),
              fields.checkbox(cell("checkNewCustomers"), said("checkNewCustomers")),
              fields.checkbox(cell("mailFirstInvoice"), said("mailFirstInvoice")),
              counted(cell("firstInvoiceDays"), "days", said("firstInvoiceDays")),
              counted(cell("priceNoticeDays"), "days", said("priceNoticeDays")),
              possibly("cancelOrdersAfter", 14, "days", "afterDue"),
              fields.optionalSelect(cell("handWork"), {
                ...said("handWork"),
                options: departmentChoices,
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
              "customers",
              fields.checkbox(cell("cancellation"), said("cancellation")),
              possibly("remindLastDay", 3, "days", "beforeLast"),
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
          einvoicing: () => [
            group(
              "receiving",
              fields.select(cell("invoiceFormat"), {
                ...said("invoiceFormat"),
                options: formatOptions(words, Format.literals),
              }),
              PeppolIdFields(h, words, fields, cell("peppolId"), said("peppolId")),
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
              "staffAccess",
              fields.checkbox(cell("staffSecondStep"), { ...said("staffSecondStep"), hint: having("staff") }),
              fields.checkbox(cell("staffReset"), said("staffReset")),
              fields.lines(cell("staffNetworks"), said("staffNetworks")),
              fields.optionalInteger(cell("blockStaffAfter"), { ...said("blockStaffAfter"), none: setup.never }),
              fields.integer(cell("blockStaffFor"), said("blockStaffFor")),
              fields.integer(cell("staffIdleMinutes"), said("staffIdleMinutes")),
              fields.integer(cell("staffSessionHours"), said("staffSessionHours")),
            ),
            group(
              "customerAccess",
              fields.checkbox(cell("customerSecondStep"), { ...said("customerSecondStep"), hint: having("customers") }),
              fields.checkbox(cell("phonePin"), said("phonePin")),
              fields.checkbox(cell("entryLinks"), said("entryLinks")),
              fields.integer(cell("customerIdleHours"), said("customerIdleHours")),
              fields.integer(cell("customerSessionDays"), said("customerSessionDays")),
            ),
            group(
              "passwords",
              fields.integer(cell("passwordLength"), said("passwordLength")),
              fields.integer(cell("passwordHistory"), said("passwordHistory")),
              fields.checkbox(cell("askForLeaks"), { ...said("askForLeaks"), hint: hostOf(Outgoing.leakedPasswords) }),
            ),
          ],
          accounts: () => [
            group(
              "signUp",
              fields.select(cell("registration"), {
                ...said("registration"),
                options: Array.map(RegistrationMode.literals, (value) => ({ value, label: setup.registration[value] })),
              }),
              fields.checkbox(cell("verifyEmail"), said("verifyEmail")),
              fields.optionalInteger(cell("restAfter"), { ...said("restAfter"), none: setup.never }),
              fields.checkbox(cell("chooseMails"), said("chooseMails")),
            ),
            h.section
              .class("card stack")
              .key("details")
              .children(
                h.div
                  .class("row-apart")
                  .children(
                    h.h2(setup.signUp.title),
                    h.a
                      .attr("href", StaffRoute.CustomFields.href({ search: { of: "Customers", edit: "new" } }))
                      .children(setup.signUp.add),
                  ),
                SignUpTable(h, words, texts, fields, custom),
              ),
            group(
              "news",
              fields.checkbox(cell("askForConsent"), said("askForConsent")),
              fields.translated(cell("consentText"), said("consentText")),
            ),
          ],
          features: () => [
            feature("affiliates", used.affiliates),
            ...(affiliates
              ? [
                  fields.group(
                    "commission",
                    said("commission"),
                    ChargeFields(h, texts, fields, cell("commission"), currency),
                  ),
                  group(
                    "payout",
                    counted(cell("commissionMaturesAfter"), "days", said("commissionMaturesAfter")),
                    fields.amount(cell("minimumPayout"), currency, said("minimumPayout")),
                    fields.checkbox(cell("commissionToBank"), said("commissionToBank")),
                  ),
                ]
              : []),
            feature("projects", used.projects),
            ...(projects
              ? [
                  group(
                    "projectWork",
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
          content: () => [
            group(
              "published",
              fields.select(cell("networkReaders"), { ...said("networkReaders"), options: readersIn(words) }),
              fields.checks(cell("shareOn"), {
                ...said("shareOn"),
                options: Array.map(ShareNetwork.literals, (value) => ({ value, label: nameOfNetwork(value) })),
              }),
              fields.select(cell("outdatedArticles"), {
                ...said("outdatedArticles"),
                options: Array.map(OutdatedText.literals, (value) => ({
                  value,
                  label: words.messages.vocabulary.outdatedText[value],
                })),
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
            group(
              "limits",
              h.p.class("small faint").children(said("taskLimits").hint),
              ...Array.map(LimitedTask.literals, (task) =>
                fields.optionalInteger(Form.at(cell("taskLimits"), task), {
                  label: vocabulary.scheduledTask[task],
                  none: texts.logs.daily.unlimited,
                }),
              ),
            ),

            group(
              "outside",
              fields.checkbox(cell("watchServers"), said("watchServers")),
              fields.checkbox(cell("lookAtDomains"), said("lookAtDomains")),
              fields.checkbox(cell("askForReleases"), { ...said("askForReleases"), hint: hostOf(Outgoing.releases) }),
            ),
          ],
          retention: () => [
            Option.match(kept, {
              onNone: () => null,
              onSome: (retention) =>
                h.section
                  .class("card stack")
                  .key("kept")
                  .children(
                    h.p.class("small faint").children(setup.retention.hint),
                    RetentionTable(h, words, texts, fields, retention),
                  ),
            }),
            group("deleting", fields.checkbox(cell("eraseLoneUsers"), said("eraseLoneUsers"))),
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
                        h.div.class("columns columns-s").children(
                          fields.rate(Form.at(revenue, "rate"), { label: ownBooks.rate }),
                          OptionalCountryField(h, words, fields, countryOf(revenue), {
                            label: words.messages.common.country,
                            none: setup.taxRules.everywhere,
                          }),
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

      /** The pages for customers that show what the rules of a section are about. */
      const pages = shownBeside[section];
      /** What the rules lead to, beside them. */
      const besides = (values: Values) => {
        if (section === "company") return Letterhead(h, texts, values);
        if (section === "web") return ConsentPreview(h, words, texts, values);
        if (section === "documents") {
          return DocumentPreview(h, { props: { rules: Option.getOrNull(triedIn(values)) } });
        }
        if (pages === undefined) return null;
        const chosen = section === "look" ? chosenIn(values) : {};
        return SitePreview(h, { props: { pages, language: visit.site.language, chosen, changes } });
      };

      return Page(h, {
        props: { title: labels.section[section] },
        view: (page) =>
          h.section.class("stack stack-l").children(
            SectionHead(h, words, texts, { title: page.title(h.h1), section, changes }),
            Loaded(h, words, needed, ({ draft: { rules }, settings }) => {
              const now = { ...settings, ...rules };
              return h.div.class("stack stack-l").children(
                section === "mails" && MailSending(h, {}),
                section === "einvoicing" && EinvoiceFormats(h, {}),
                section === "automation" && visit.may("logs") && DailyFigures(h, {}),
                Option.match(kept, {
                  onNone: () => null,
                  onSome: (retention) => RetentionFigures(h, words, texts, retention),
                }),
                // The first one is the default one, in which the operator thinks.
                Option.match(Array.head(visit.site.currencies), {
                  onNone: () => null,
                  onSome: (currency) =>
                    (isGuarded(section) ? SafeguardsForm : SectionForm)(h, {
                      key: section,
                      props: { subject: { section }, initial: filled(now) },
                      view: (form) => {
                        const fields = Fields.of(h, words, form, isWritten ? "pairs" : "rows");
                        const aside = besides(form.whole.value);
                        const parts = groupsOf(form, fields, currency, filled(settings));
                        const groups = groupsAmong(Struct.keys(own.groups), parts);
                        const sheet = fields.sheet(...parts, fields.save());

                        return h.div.class("stack").children(
                          section === "domains" &&
                            DomainTimeline(h, words, texts, {
                              now: settings,
                              // As long as something is no value, it stands there as it was.
                              next: Option.getOrElse(daysIn(form.whole.value), () => now),
                            }),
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
                            .class(
                              aside === null ? "" : isWritten || section === "accounts" ? "beside" : "stack",
                              (section === "look" || section === "documents") && "preview-beside",
                            )
                            .children(
                              section === "look"
                                ? h.div
                                    .class("stack stack-l")
                                    .children(sheet, LookFiles(h, { props: { published: settings, wanted: now } }))
                                : sheet,
                              aside,
                            ),
                        );
                      },
                    }),
                }),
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
      GetRetention.layer,
      GetSetupState.layer,
      GetSecondSteps.layer,
      ListFields.layer,
      DraftSettings.layer,
      DraftSafeguards.layer,
      ListDepartments.layer,
    ]),
  );
