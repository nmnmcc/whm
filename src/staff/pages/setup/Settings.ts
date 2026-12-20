/** The business rules of the operator, one section at a time. */
import { Array, Match, Option, pipe, Schema, String, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { PlaceForm } from "#components/Address";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { blankAddress, languages, OwnZoneField } from "#components/Profile";
import { RegistrantFields } from "#components/Registrant";
import { Words } from "#components/Words";
import type { Charge } from "#domain/Charge";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import { Section, sectionOf, Settings as Rules, SettingsForm } from "#domain/Settings";
import { CountryCode } from "#domain/Text";
import { countries } from "#localization/Names";

import { commands } from "../../Client.ts";
import { blankMarkup, MarkupFields } from "../../MarkupFields.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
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

      const chargeFields = (
        fields: Fields.Fields<typeof Schema.Never.Type, Values>,
        cell: Form.Cell<Off, Values>,
        currency: Currency,
      ) =>
        Match.valueTags(cell.value, {
          Share: (share) => fields.rate(Form.at({ ...cell, value: share }, "rate"), { label: own.rate }),
          Fixed: (fixed) =>
            fields.amount(Form.at({ ...cell, value: fixed }, "amount"), currency, { label: own.amount }),
        });

      const inputs = (form: Fields.Parts<Values>, currency: Currency) => {
        const fields = Fields.of(h, words, form);
        const { cell } = fields;
        const said = (name: keyof Values) => ({
          label: labels.setting[name].label,
          hint: labels.setting[name].help,
        });
        const {
          affiliates,
          commission,
          companyCountry,
          companyEmail,
          companyName,
          domainContact,
          lateFee,
          premiumDomains,
          taxes,
        } = form.whole.value;
        /** Most operators look after the domains as a company. */
        const nobody: NonNullable<Values["domainContact"]> = {
          givenName: "",
          familyName: "",
          organization: companyName,
          email: companyEmail ?? "",
          phone: "",
          address: blankAddress(Option.getOrNull(Schema.decodeOption(Schema.NullOr(CountryCode))(companyCountry))),
        };
        const blank: Readonly<Record<Off["_tag"], Off>> = {
          Share: { _tag: "Share", rate: noNumber },
          Fixed: { _tag: "Fixed", amount: noNumber },
        };
        const kinds = [
          { value: "Share", label: own.share },
          { value: "Fixed", label: own.fixed },
        ] as const;
        const premiumFields = (premium: NonNullable<Values["premiumDomains"]>) => {
          const part: Form.Cell<typeof premium, Values> = {
            path: "premiumDomains",
            value: premium,
            set: (next) => ({ ...form.whole.value, premiumDomains: next }),
          };
          return [
            fields.entries(Form.at(part, "ranges"), {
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
            ...MarkupFields(fields, texts, Form.at(part, "beyond"), currency, own.beyond),
          ];
        };
        const of = (cells: Form.Cell<Off, Values>) => chargeFields(fields, cells, currency);

        return {
          company: () => [
            fields.text(cell("companyName"), said("companyName")),
            fields.optionalText(cell("companyEmail"), { ...said("companyEmail"), type: "email" }),
            fields.area(cell("companyAddress"), { ...said("companyAddress"), rows: 3 }),
            PlaceForm(h, {
              props: { country: Option.none(), language: words.language },
              view: ({ codes }) =>
                fields.optionalSelect(cell("companyCountry"), {
                  ...said("companyCountry"),
                  options: countries(words.format, codes),
                }),
            }),
            fields.text(cell("companyTaxId"), said("companyTaxId")),
            fields.select(cell("language"), { ...said("language"), options: languages }),
            OwnZoneField(h, words, fields, cell("timeZone"), said("timeZone")),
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
          ],
          invoices: () => [
            fields.text(cell("invoicePrefix"), said("invoicePrefix")),
            fields.integer(cell("invoiceDaysBefore"), said("invoiceDaysBefore")),
            fields.optionalInteger(cell("remindDaysBefore"), { ...said("remindDaysBefore"), none: setup.never }),
            fields.integers(cell("overdueNoticeDays"), { ...said("overdueNoticeDays"), none: setup.never }),
            fields.checkbox(cell("applyCredit"), said("applyCredit")),
            fields.integer(cell("chargeDaysBefore"), said("chargeDaysBefore")),
            fields.select(
              {
                path: "lateFee.fee._tag",
                value: lateFee === null ? "none" : lateFee.fee._tag,
                set: (kind) => ({
                  ...form.whole.value,
                  lateFee: kind === "none" ? null : { after: lateFee?.after ?? noNumber, fee: blank[kind] },
                }),
              },
              { ...said("lateFee"), options: [{ value: "none", label: own.noLateFee }, ...kinds] },
            ),
            lateFee !== null &&
              of({
                path: "lateFee.fee",
                value: lateFee.fee,
                set: (fee) => ({ ...form.whole.value, lateFee: { ...lateFee, fee } }),
              }),
            lateFee !== null &&
              fields.integer(
                {
                  path: "lateFee.after",
                  value: lateFee.after,
                  set: (after) => ({ ...form.whole.value, lateFee: { ...lateFee, after } }),
                },
                { label: own.lateFeeAfter },
              ),
          ],
          services: () => [
            fields.checkbox(cell("acceptPaidOrders"), said("acceptPaidOrders")),
            fields.optionalInteger(cell("cancelOrdersAfter"), { ...said("cancelOrdersAfter"), none: setup.never }),
            fields.optionalInteger(cell("suspendAfter"), { ...said("suspendAfter"), none: setup.never }),
            fields.checkbox(cell("unsuspendWhenPaid"), said("unsuspendWhenPaid")),
            fields.optionalInteger(cell("terminateAfter"), { ...said("terminateAfter"), none: setup.never }),
            fields.checkbox(cell("cancellation"), said("cancellation")),
            fields.checkbox(cell("creditDowngrades"), said("creditDowngrades")),
          ],
          domains: () => [
            fields.integers(cell("domainNoticesBefore"), { ...said("domainNoticesBefore"), none: setup.never }),
            fields.integers(cell("domainNoticesAfter"), { ...said("domainNoticesAfter"), none: setup.never }),
            fields.integer(cell("domainsDueBefore"), said("domainsDueBefore")),
            fields.integer(cell("syncDomainsEvery"), said("syncDomainsEvery")),
            fields.integer(cell("syncComingEvery"), said("syncComingEvery")),
            fields.checkbox(cell("followRegistrars"), said("followRegistrars")),
            fields.checkbox(cell("internationalNames"), said("internationalNames")),
            fields.lines(cell("nameservers"), { ...said("nameservers"), rows: 3 }),
            fields.checkbox(
              {
                path: "domainContact.isSomebody",
                value: domainContact !== null,
                set: (is) => ({ ...form.whole.value, domainContact: is ? nobody : null }),
              },
              said("domainContact"),
            ),
            domainContact !== null &&
              RegistrantFields(h, words, fields, {
                path: "domainContact",
                value: domainContact,
                set: (next) => ({ ...form.whole.value, domainContact: next }),
              }),
            fields.checkbox(cell("lateRenewals"), said("lateRenewals")),
            fields.checkbox(cell("customersRelease"), said("customersRelease")),
            fields.checkbox(cell("customersRemove"), said("customersRemove")),
            fields.lines(cell("spotlight"), { ...said("spotlight"), rows: 4 }),
            fields.integer(cell("suggestions"), said("suggestions")),
            fields.lines(cell("suggestedExtensions"), { ...said("suggestedExtensions"), rows: 4 }),
            fields.checkbox(
              {
                path: "premiumDomains.isSold",
                value: premiumDomains !== null,
                set: (is) => ({
                  ...form.whole.value,
                  premiumDomains: is ? { ranges: [], beyond: blankMarkup } : null,
                }),
              },
              said("premiumDomains"),
            ),
            ...(premiumDomains === null ? [] : premiumFields(premiumDomains)),
          ],
          taxes: () => [
            fields.checkbox(cell("taxes"), said("taxes")),
            h.p(h.a.attr("href", StaffRoute.TaxRules.href()).children(titles.TaxRules)),
            // The others say how taxes are charged.
            ...(taxes
              ? [
                  fields.checkbox(cell("taxInclusive"), said("taxInclusive")),
                  fields.checkbox(cell("taxCompound"), said("taxCompound")),
                  fields.checkbox(cell("taxPerLine"), said("taxPerLine")),
                  fields.checkbox(cell("taxDomains"), said("taxDomains")),
                  fields.checkbox(cell("taxLateFees"), said("taxLateFees")),
                  fields.checkbox(cell("taxWrittenLines"), said("taxWrittenLines")),
                ]
              : []),
          ],
          accounts: () => [
            fields.checkbox(cell("registration"), said("registration")),
            fields.checkbox(cell("verifyEmail"), said("verifyEmail")),
          ],
          affiliates: () => [
            fields.checkbox(cell("affiliates"), said("affiliates")),
            ...(affiliates
              ? [
                  fields.select(
                    {
                      path: "commission._tag",
                      value: commission._tag,
                      set: (kind) => ({ ...form.whole.value, commission: blank[kind] }),
                    },
                    { ...said("commission"), options: kinds },
                  ),
                  of(cell("commission")),
                  fields.integer(cell("commissionMaturesAfter"), said("commissionMaturesAfter")),
                  fields.amount(cell("minimumPayout"), currency, said("minimumPayout")),
                ]
              : []),
          ],
          support: () => [
            fields.optionalInteger(cell("closeTicketsAfter"), { ...said("closeTicketsAfter"), none: setup.never }),
            fields.checkbox(cell("reopenByMail"), said("reopenByMail")),
            fields.checkbox(cell("copiesByMail"), said("copiesByMail")),
            fields.series(
              cell("attachmentTypes"),
              // Some write the extension without its dot.
              {
                show: (type) => type,
                read: (typed) => `.${pipe(typed, String.replace(/^\./, ""), String.toLowerCase)}`,
              },
              said("attachmentTypes"),
            ),
            fields.integer(cell("attachmentMegabytes"), said("attachmentMegabytes")),
          ],
          mails: () => [
            fields.checkbox(cell("sendMails"), said("sendMails")),
            fields.text(cell("staffSender"), said("staffSender")),
            fields.optionalText(cell("copyOfAll"), { ...said("copyOfAll"), type: "email" }),
            fields.translated(cell("mailHeader"), { ...said("mailHeader"), rows: 3 }),
            fields.translated(cell("mailSignature"), { ...said("mailSignature"), rows: 3 }),
            fields.translated(cell("mailFooter"), { ...said("mailFooter"), rows: 3 }),
          ],
          automation: () => [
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
            fields.integer(cell("keepModuleLogs"), said("keepModuleLogs")),
            fields.integer(cell("keepIncomingMails"), said("keepIncomingMails")),
          ],
        }[section]();
      };

      return Page(h, {
        props: { title: labels.section[section] },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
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
                        return fields.form(...inputs(form, currency), fields.submit(words.messages.common.save));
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
