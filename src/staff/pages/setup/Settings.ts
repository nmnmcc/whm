/** The business rules of the operator, one section at a time. */
import { List, ListIcon, ListItemLink } from "@nmnmcc/material/List";
import { Array, Match, Option, pipe, Schema, String, Struct } from "effect";
import { Component, UiHttpApi, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { PlaceForm } from "#components/Address";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages, OwnZoneField } from "#components/Profile";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import type { Charge } from "#domain/Charge";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import { Section, sectionOf, Settings as Rules, SettingsForm } from "#domain/Settings";
import { AfterOrder } from "#domain/Vocabulary";
import { countries } from "#localization/Names";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { DaysAheadFields } from "../DaysAheadFields.ts";
import { DueDates, Letterhead, TaxExample } from "./Consequences.ts";
import { GetSettings } from "./Parts.ts";

class SaveSettings extends UiHttpApi.CommandService<SaveSettings>()("staff/SaveSettings", {
  ...commands,
  group: "setup",
  endpoint: "saveSettings",
}) {}

const keysOf = (section: Section) => Array.filter(Struct.keys(sectionOf), (key) => sectionOf[key] === section);

const SectionForm = Form.about(
  "SectionForm",
  Schema.Struct({
    section: Section,
    /** All rules as they are now. Those of the other sections may have changed since this one was opened. */
    now: Rules,
  }),
  {
    input: SettingsForm,
    command: SaveSettings,
    args: (payload, { now, section }) => ({ payload: { ...now, ...Struct.pick(payload, keysOf(section)) } }),
  },
);
const filled = Form.filled(SettingsForm);
type Values = typeof SettingsForm.Encoded;
type Off = typeof Charge.Encoded;

/** A fee or a commission that nobody has thought about yet. */
const blank: Readonly<Record<Off["_tag"], Off>> = {
  Share: { _tag: "Share", rate: noNumber },
  Fixed: { _tag: "Fixed", amount: noNumber },
};

export const Settings = Html.component({
  name: "Settings",
  props: Schema.Struct({ route: StaffRoute.subset(["Settings"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { settings: { query: GetSettings, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { settings: labels, setup, titles } = texts;
      const own = setup.settings;
      const { section } = h.props.route.params;

      /** The rules of the section, those that belong together in a group. */
      const groupsOf = (form: Fields.Parts<Values>, currency: Currency) => {
        const fields = Fields.of(h, words, form);
        const { cell } = fields;
        const said = (name: keyof Values) => ({
          label: labels.setting[name].label,
          hint: labels.setting[name].help,
        });
        const group = <C extends View.Children<typeof Schema.Never.Type>>(
          name: keyof typeof own.groups,
          ...children: C
        ) => fields.group(name, { label: own.groups[name] }, ...children);
        const { affiliates, renewAhead, taxes } = form.whole.value;
        const unitOf = (unit: keyof typeof own.units, value: number) => own.units[unit](words.format.count(value));

        /** A number of days or hours, with what they are counted from behind it. */
        const counted = (
          counts: Form.Cell<number, Values>,
          unit: keyof typeof own.units,
          options: Fields.Labelled = { label: own.when },
        ) => fields.integer(counts, { ...options, unit: unitOf(unit, counts.value) });

        /** The same for what can be switched off. */
        const possibly = (
          name: "cancelOrdersAfter" | "closeTicketsAfter" | "remindDaysBefore" | "suspendAfter" | "terminateAfter",
          start: number,
          unit: keyof typeof own.units,
        ) => fields.switched(cell(name), { ...said(name), start }, (counts) => counted(counts, unit));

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

        return {
          company: () => [
            group(
              "identity",
              fields.text(cell("companyName"), said("companyName")),
              fields.area(cell("companyAddress"), { ...said("companyAddress"), rows: 3 }),
              fields.optionalText(cell("companyEmail"), { ...said("companyEmail"), type: "email" }),
              fields.text(cell("companyTaxId"), said("companyTaxId")),
            ),
            group(
              "place",
              PlaceForm(h, {
                props: { country: Option.none(), language: words.language },
                view: ({ codes }) =>
                  fields.optionalSelect(cell("companyCountry"), {
                    ...said("companyCountry"),
                    options: countries(words.format, codes),
                  }),
              }),
              OwnZoneField(h, words, fields, cell("timeZone"), said("timeZone")),
              fields.select(cell("language"), { ...said("language"), options: languages }),
            ),
            group(
              "pages",
              fields.optionalText(cell("termsUrl"), { ...said("termsUrl"), type: "url" }),
              fields.entries(cell("footerLinks"), {
                ...said("footerLinks"),
                add: own.addLink,
                blank: { label: {}, url: "" },
                entry: (link) =>
                  h.div
                    .class("stack")
                    .children(
                      fields.translated(Form.at(link, "label"), { label: own.linkText }),
                      fields.text(Form.at(link, "url"), { label: own.linkUrl, type: "url" }),
                    ),
              }),
            ),
          ],
          invoices: () => [
            group(
              "issue",
              fields.text(cell("invoicePrefix"), said("invoicePrefix")),
              counted(cell("invoiceDaysBefore"), "beforeDue", said("invoiceDaysBefore")),
              fields.checkbox(cell("billOnRegistrationDay"), said("billOnRegistrationDay")),
              fields.checkbox(cell("applyCredit"), said("applyCredit")),
            ),
            group(
              "collect",
              possibly("remindDaysBefore", 7, "beforeDue"),
              counted(cell("chargeDaysBefore"), "beforeDue", said("chargeDaysBefore")),
              fields.checkbox(cell("renewAhead"), said("renewAhead")),
              renewAhead &&
                DaysAheadFields(words, fields, cell("renewAheadDays"), {
                  ...said("renewAheadDays"),
                  unit: (days) => unitOf("beforeDue", days),
                }),
            ),
            group(
              "late",
              fields.integers(cell("overdueNoticeDays"), {
                ...said("overdueNoticeDays"),
                none: setup.never,
                // It stands behind several numbers.
                unit: unitOf("afterDue", noNumber),
              }),
              fields.switched(
                cell("lateFee"),
                { ...said("lateFee"), start: { after: noNumber, fee: blank.Share } },
                (fee) =>
                  h.div
                    .class("stack")
                    .children(charge(Form.at(fee, "fee")), counted(Form.at(fee, "after"), "afterDue")),
              ),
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
              possibly("cancelOrdersAfter", 14, "afterDue"),
            ),
            group(
              "unpaid",
              possibly("suspendAfter", 3, "afterDue"),
              fields.checkbox(cell("unsuspendWhenPaid"), said("unsuspendWhenPaid")),
              possibly("terminateAfter", 30, "afterDue"),
            ),
            group(
              "customers",
              fields.checkbox(cell("cancellation"), said("cancellation")),
              fields.checkbox(cell("creditDowngrades"), said("creditDowngrades")),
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
          accounts: () => [
            group(
              "signUp",
              fields.checkbox(cell("registration"), said("registration")),
              fields.checkbox(cell("verifyEmail"), said("verifyEmail")),
            ),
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
              possibly("closeTicketsAfter", 72, "afterAnswer"),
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
          mails: () => [
            group(
              "sending",
              fields.checkbox(cell("sendMails"), said("sendMails")),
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
              "domains",
              counted(cell("syncDomainsEvery"), "hours", said("syncDomainsEvery")),
              fields.lines(cell("nameservers"), { ...said("nameservers"), rows: 3 }),
            ),
            group(
              "logs",
              counted(cell("keepModuleLogs"), "days", said("keepModuleLogs")),
              counted(cell("keepIncomingMails"), "days", said("keepIncomingMails")),
            ),
          ],
        }[section]();
      };

      /** What the rules lead to, beside them. */
      const besides = (values: Values, { companyCountry }: Rules, currency: Currency) =>
        Match.value(section).pipe(
          Match.when("company", () => Letterhead(h, texts, values)),
          Match.when("invoices", () => DueDates(h, words, texts, values, "services")),
          Match.when("services", () => DueDates(h, words, texts, values, "invoices")),
          Match.when("taxes", () =>
            h.aside.class("card stack stays").children(
              values.taxes &&
                companyCountry !== null &&
                TaxExample(h, {
                  props: {
                    country: companyCountry,
                    currency,
                    ...Struct.pick(values, ["taxCompound", "taxInclusive", "taxPerLine"]),
                  },
                }),
              List(h, { label: own.also, variant: "segmented" }).children(
                ...Array.map(
                  [
                    { name: "TaxRules", icon: "rule", href: StaffRoute.TaxRules.href() },
                    { name: "Authorities", icon: "account_balance", href: StaffRoute.Authorities.href() },
                  ] as const,
                  ({ href, icon, name }) =>
                    ListItemLink(h, {
                      headline: titles[name],
                      supportingText: setup.hub.about[name],
                      leading: [ListIcon(h, icon)],
                      href,
                    }).key(name),
                ),
              ),
            ),
          ),
          Match.orElse(() => null),
        );

      return Page(h, {
        props: { title: labels.section[section] },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: setup.hub.about[section] }),
            Loaded(h, words, h.queries.settings, (now) =>
              h.div.children(
                // The first one is the default one, in which the operator thinks.
                Option.match(Array.head(visit.site.currencies), {
                  onNone: () => null,
                  onSome: (currency) =>
                    SectionForm(h, {
                      key: section,
                      props: { subject: { now, section }, initial: filled(now) },
                      view: (form) => {
                        const fields = Fields.of(h, words, form);
                        const aside = besides(form.whole.value, now, currency);
                        return h.div
                          .class(aside === null ? "" : "beside")
                          .children(
                            aside,
                            fields.sheet(...groupsOf(form, currency), fields.submit(words.messages.common.save)),
                          );
                      },
                    }),
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetSettings.layer, SaveSettings.layer]));
