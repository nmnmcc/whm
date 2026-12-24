/** What happens around the day on which a renewal is due, as long as nobody pays: every step with its day. */
import { Array, Equal, Option, Order, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { noNumber } from "#domain/Problem";
import { Renewed, SettingsForm } from "#domain/Settings";
import type { RuleName } from "#domain/SettingsVersions";
import type { TemplateName } from "#domain/Templates";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ValueLines } from "../../Values.ts";
import { Visit } from "../../Visit.ts";
import { blankCharge, ChargeFields } from "./ChargeFields.ts";
import { FlowTimeline, nameOfRenewed } from "./FlowTimeline.ts";
import { MovedSuspensions } from "./MovedSuspensions.ts";
import { GetSettings, GetSettingsDraft } from "./Parts.ts";
import { valueIn } from "./RuleValues.ts";
import { DraftSettings, filled, saying, SectionForm, type Values } from "./SectionForm.ts";
import { SectionHead } from "./SectionHead.ts";

const read = Schema.decodeOption(SettingsForm);

type Side = "after" | "before";

/** Where a step stands among the others. */
const placeOf = (side: Side, days: number) => (side === "before" ? -days : days);

export const BillingFlow = Html.component({
  name: "BillingFlow",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    settings: { query: GetSettings, args: () => ({}) },
    draft: { query: GetSettingsDraft, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { permissions, settings: labels, setup, templates, titles } = texts;
      const own = setup.settings.flow;
      const { count, days: daysOf } = words.format;
      const { common } = words.messages;
      const needed = AsyncResult.all({ draft: h.queries.draft, settings: h.queries.settings });
      const changes = Option.match(AsyncResult.value(h.queries.draft), {
        onNone: () => [],
        onSome: (draft) => draft.changes,
      });
      const said = saying(texts);
      const valueOf = valueIn(words, texts, { currencies: visit.site.currencies, departments: [] });

      /** All steps in the order in which they were when the page was opened, so that none moves while its day is typed. */
      const stepsOf = (fields: Fields.Fields<never, Values>, published: SettingsForm, known: Values) => {
        const { cell } = fields;
        const before = filled(published);

        const dayField = (day: Form.Cell<number, Values>, side: Side, label: string) =>
          h.div.class("cell-field").children(
            fields.integer(day, {
              label,
              unit: (side === "before" ? own.daysBefore : own.daysAfter)(count(day.value)),
            }),
          );
        const undo = (next: Values) => fields.changes(common.undo, next);
        /** What a rule was, where it is something else now. */
        const once = (rule: RuleName) =>
          Equal.equals(cell(rule).value, before[rule])
            ? null
            : h.div.class("row").children(ValueLines(h, valueOf(rule, published)), undo(cell(rule).set(before[rule])));

        /** A step on a day that is null as long as it is not done. */
        const possibly = (
          rule: "cancelInvoicesAfter" | "remindDaysBefore" | "suspendAfter" | "terminateAfter",
          start: number,
          side: Side,
          mail: TemplateName | null,
        ) => {
          const { path, set, value } = cell(rule);
          const { hint: about, label } = said(rule);
          return {
            key: rule,
            name: label,
            about,
            mail,
            place: placeOf(side, known[rule] ?? start),
            day: value === null ? null : dayField({ path, set, value }, side, label),
            before: once(rule),
            isOn: fields.rowSwitch(cell(rule), { label, start }),
          };
        };

        const invoiced = Array.map(Renewed.literals, (what) => {
          const day = Form.at(cell("invoiceDaysBefore"), what);
          const { label } = said("invoiceDaysBefore");
          const about = nameOfRenewed(texts, what);
          return {
            key: `invoice ${what}`,
            name: label,
            about,
            mail: "InvoiceCreated" as const,
            place: -known.invoiceDaysBefore[what],
            day: dayField(day, "before", `${label}, ${about}`),
            before:
              day.value === before.invoiceDaysBefore[what]
                ? null
                : h.div
                    .class("row")
                    .children(daysOf(before.invoiceDaysBefore[what]), undo(day.set(before.invoiceDaysBefore[what]))),
            isOn: null,
          };
        });
        const again = cell("chargeAgain");
        const { every } = known.chargeAgain ?? { every: 3 };
        const fee = cell("lateFee");
        const notices = cell("overdueNoticeDays");
        const steps = [
          ...invoiced,
          possibly("remindDaysBefore", 7, "before", "InvoiceReminder"),
          {
            key: "charge",
            name: said("chargeDaysBefore").label,
            about: undefined,
            mail: "PaymentFailed" as const,
            place: -known.chargeDaysBefore,
            day: dayField(cell("chargeDaysBefore"), "before", said("chargeDaysBefore").label),
            before: once("chargeDaysBefore"),
            isOn: null,
          },
          {
            key: "again",
            name: said("chargeAgain").label,
            about: undefined,
            mail: "PaymentFailed" as const,
            place: every - known.chargeDaysBefore,
            day:
              again.value === null
                ? null
                : h.div.class("cell-fields").children(
                    fields.integer(Form.at({ ...again, value: again.value }, "every"), {
                      label: setup.settings.againEvery,
                      unit: setup.settings.units.days(count(again.value.every)),
                    }),
                    fields.integer(Form.at({ ...again, value: again.value }, "times"), {
                      label: setup.settings.againTimes,
                      unit: setup.settings.units.times(count(again.value.times)),
                    }),
                  ),
            before: once("chargeAgain"),
            isOn: fields.rowSwitch(again, { label: said("chargeAgain").label, start: { every: 3, times: 3 } }),
          },
          ...Array.map(Form.entriesOf(notices), (day, index) => ({
            key: `notice ${index}`,
            name: words.messages.vocabulary.pursuitStep.notice,
            about: undefined,
            mail: "InvoiceOverdue" as const,
            // One that was just added stands last.
            place: known.overdueNoticeDays[index] ?? Number.POSITIVE_INFINITY,
            day: dayField(day, "after", words.messages.vocabulary.pursuitStep.notice),
            before: null,
            isOn: fields.changesBeside("delete", own.removeNotice, Form.removed(notices, index)),
          })),
          {
            key: "fee",
            name: said("lateFee").label,
            about: undefined,
            mail: null,
            place: known.lateFee?.after ?? 10,
            day:
              fee.value === null
                ? null
                : dayField(Form.at({ ...fee, value: fee.value }, "after"), "after", said("lateFee").label),
            before: once("lateFee"),
            isOn: fields.rowSwitch(fee, {
              label: said("lateFee").label,
              start: { after: noNumber, fee: blankCharge.Share, minimum: null },
            }),
          },
          possibly("suspendAfter", 3, "after", "ServiceSuspended"),
          possibly("terminateAfter", 30, "after", "ServiceEnded"),
          possibly("cancelInvoicesAfter", 90, "after", null),
        ];
        return Array.sortWith(steps, ({ place }) => place, Order.Number);
      };

      return Page(h, {
        props: { title: labels.section.flow },
        view: (page) =>
          h.section.class("stack stack-l").children(
            SectionHead(h, words, texts, {
              title: page.title(h.h1),
              section: "flow",
              changes,
              more: [
                LinkButton(h, {
                  label: titles.FlowSimulation,
                  href: StaffRoute.FlowSimulation.href(),
                  icon: "play",
                }),
              ],
            }),
            Loaded(h, words, needed, ({ draft: { rules }, settings }) => {
              const wanted = { ...settings, ...rules };
              const known = filled(wanted);
              return h.div.class("stack stack-l").children(
                // The first one is the default one, in which the operator thinks.
                Option.match(Array.head(visit.site.currencies), {
                  onNone: () => null,
                  onSome: (currency) =>
                    SectionForm(h, {
                      props: { subject: { section: "flow" }, initial: known },
                      view: (form) => {
                        const fields = Fields.of(h, words, form, "rows");
                        const { cell } = fields;
                        const fee = cell("lateFee");
                        return h.div.class("stack stack-l").children(
                          FlowTimeline(h, words, texts, {
                            now: settings,
                            // As long as something is no value, it stands there as it was.
                            next: Option.getOrElse(read(form.whole.value), () => wanted),
                          }),
                          fields.sheet(
                            h.section.class("card stack").children(
                              h.div
                                .class("row-apart")
                                .children(
                                  h.h2(own.steps),
                                  fields.changes(own.addNotice, Form.added(cell("overdueNoticeDays"), noNumber)),
                                ),
                              Table(h, words, {
                                rows: stepsOf(fields, settings, known),
                                empty: { add: null },
                                key: ({ key }) => key,
                                columns: [
                                  {
                                    name: own.action,
                                    cell: ({ about, name }) =>
                                      about === undefined
                                        ? name
                                        : h.div.children(name, h.p.class("faint").children(about)),
                                  },
                                  { name: own.from, cell: ({ day }) => day },
                                  {
                                    name: own.mail,
                                    cell: ({ mail }) =>
                                      mail !== null &&
                                      h.a
                                        .attr("href", StaffRoute.MailTemplate.href({ params: { message: mail } }))
                                        .children(templates.title[mail]),
                                  },
                                  { name: permissions.before, cell: ({ before }) => before },
                                  {
                                    name: setup.isOn,
                                    cell: ({ isOn }) => isOn ?? h.span.class("short").children(own.always),
                                  },
                                ],
                              }),
                            ),
                            fields.group(
                              "rules",
                              { label: own.rules },
                              fields.checkbox(cell("unsuspendWhenPaid"), said("unsuspendWhenPaid")),
                              fee.value !== null &&
                                ChargeFields(h, texts, fields, Form.at({ ...fee, value: fee.value }, "fee"), currency),
                              // A share of a small invoice may be less than what it costs to ask for it.
                              fee.value?.fee._tag === "Share" &&
                                fields.optionalAmount(Form.at({ ...fee, value: fee.value }, "minimum"), currency, {
                                  label: setup.settings.lateFeeMinimum,
                                  hint: setup.settings.lateFeeMinimumHint,
                                }),
                            ),
                            fields.save(),
                          ),
                        );
                      },
                    }),
                }),
                visit.may("billing") && MovedSuspensions(h, {}),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetSettings.layer, GetSettingsDraft.layer, DraftSettings.layer]));
