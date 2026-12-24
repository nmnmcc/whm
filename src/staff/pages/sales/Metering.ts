/** What a service uses of what is paid for by how much of it is used: what this month costs so far, what came before, and its limit. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import { Facts } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { type Tariff, UsageLimit } from "#domain/Metering";
import type { Currency } from "#domain/Money";
import { StaffServiceView, Usage } from "#domain/Services";
import { isLiveService } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { InvoiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { TroubleText } from "../logs/TroubleText.ts";

class GetMetering extends UiHttpApi.QueryService<GetMetering>()("staff/GetMetering", {
  ...queries,
  group: "staffServices",
  endpoint: "metering",
}) {}
class ReadUsage extends UiHttpApi.CommandService<ReadUsage>()("staff/ReadUsage", {
  ...commands,
  group: "staffServices",
  endpoint: "readUsage",
}) {}
class ReportUsage extends UiHttpApi.CommandService<ReportUsage>()("staff/ReportUsage", {
  ...commands,
  group: "staffServices",
  endpoint: "reportUsage",
}) {}
class LimitUsage extends UiHttpApi.CommandService<LimitUsage>()("staff/LimitUsage", {
  ...commands,
  group: "staffServices",
  endpoint: "limitUsage",
}) {}

const ReadButton = Action.make("ReadUsageButton", ServiceId, {
  command: ReadUsage,
  args: (id) => ({ params: { id } }),
});

const ReadingForm = Form.about("ReadingForm", ServiceId, {
  input: Schema.Struct({ diskMegabytes: Usage.fields.diskMegabytes, trafficMegabytes: Usage.fields.trafficMegabytes }),
  command: ReportUsage,
  args: (measured, id) => ({ params: { id }, payload: { ...measured, diskLimit: null, trafficLimit: null } }),
});

const LimitForm = Form.about("UsageLimitForm", ServiceId, {
  input: Schema.Struct({ limit: Schema.NullOr(UsageLimit) }),
  command: LimitUsage,
  args: ({ limit }, id) => ({ params: { id }, payload: limit }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });

const { Service: address } = Router.navigable(StaffRoute);

export const Metering = Html.component({
  name: "Metering",
  props: Schema.Struct({
    service: StaffServiceView,
    /** Which of its forms is open. */
    form: Schema.NullOr(Schema.Literals(["reading", "limit"])),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { use: { query: GetMetering, args: ({ props: { service } }) => ({ params: { id: service.id } }) } },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => $.run(address.push({ params: { id: $.props.service.id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { metric: names } = messages.vocabulary;
      const { sales, titles } = texts;
      const { usage: pricing } = texts.catalog.products;
      const own = sales.service.metering;
      const { form: open, service } = h.props;
      const { id } = service;
      const back = StaffRoute.Service.href({ params: { id } });
      const at = (form: "limit" | "reading") => StaffRoute.Service.href({ params: { id }, search: { form } });
      const onEmit = { Sent: () => Message.Finished() };

      const pricesIn = (currency: Currency, { scheme, steps }: Tariff) =>
        h.div.children(
          ...Array.map(steps, ({ from, price }, index) => {
            const each = format.unitPrice(price, currency);
            return h.div.key(`${from}`).children(index === 0 ? each : own.beyond(each, format.quantity(from)));
          }),
          steps.length > 1 && h.div.class("faint small").children(pricing.schemes[scheme]),
        );

      const reading = () =>
        ReadingForm(h, {
          props: { subject: id, initial: { diskMegabytes: null, trafficMegabytes: null }, success: own.kept },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.optionalInteger(fields.cell("diskMegabytes"), { label: names.disk, unit: own.megabytes }),
              fields.optionalInteger(fields.cell("trafficMegabytes"), {
                label: names.traffic,
                hint: own.counterHint,
                unit: own.megabytes,
              }),
              fields.finish(messages.common.save, back),
            );
          },
        });

      const limiting = (limit: UsageLimit | null, currency: Currency) =>
        LimitForm(h, {
          props: { subject: id, initial: { limit } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { path, set, value } = fields.cell("limit");
            return fields.form(
              fields.optionalAmount(
                {
                  path: `${path}.amount`,
                  value: value?.amount ?? null,
                  set: (amount) => set(amount === null ? null : { amount, stops: value?.stops ?? false }),
                },
                currency,
                { label: own.limit, hint: own.limitHint, none: own.noLimit },
              ),
              value !== null && fields.checkbox(Form.at({ path, set, value }, "stops"), { label: own.stops }),
              fields.finish(messages.common.save, back),
            );
          },
        });

      return Loaded(h, words, h.queries.use, ({ cost, limit, past, running, silence }) => {
        const isCounting = Array.isReadonlyArrayNonEmpty(running);
        if (!isCounting && !Array.isReadonlyArrayNonEmpty(past)) return h.span.attr("hidden", "");
        const isLive = isLiveService(service.status);
        const { currency } = cost;
        return h.div.class("stack stack-l").children(
          isCounting &&
            Part(
              h,
              { title: pricing.title },
              silence !== null &&
                h.div
                  .class("notice notice-warn stack")
                  .children(
                    h.p(own.silent(format.instant(silence.since))),
                    TroubleText(h, { texts, words }, silence.trouble),
                  ),
              Table(h, words, {
                rows: running,
                key: (meter) => meter.id,
                empty: { add: null },
                columns: [
                  { name: own.measured, cell: ({ metric }) => names[metric] },
                  {
                    name: own.used,
                    isNumber: true,
                    cell: ({ statement: { used } }) => (used === null ? null : format.quantity(used)),
                  },
                  {
                    name: own.included,
                    isNumber: true,
                    cell: ({ statement: { included } }) => format.quantity(included),
                  },
                  { name: own.perUnit, cell: ({ tariff }) => pricesIn(currency, tariff) },
                  { name: own.cost, isNumber: true, cell: (meter) => format.money(meter.cost) },
                ],
                sums: [{ label: own.untilNow, value: format.money(cost), isTotal: true }],
              }),
              Facts(h, [
                [
                  own.limit,
                  limit === null
                    ? own.noLimit
                    : (limit.stops ? own.stopsAt : own.tellsAt)(format.money({ amount: limit.amount, currency })),
                ],
              ]),
              h.div
                .class("row")
                .children(
                  isLive &&
                    service.panel !== null &&
                    visit.may("services.change") &&
                    ReadButton(h, { props: { subject: id, label: own.read, success: own.kept } }),
                  isLive && Opening(h, { key: "reading", props: { label: own.enter, href: at("reading") } }),
                  Opening(h, { key: "limit", props: { label: own.setLimit, href: at("limit") } }),
                ),
            ),
          Array.isReadonlyArrayNonEmpty(past) &&
            Part(
              h,
              { title: own.past },
              Table(h, words, {
                rows: past,
                key: (meter) => meter.id,
                empty: { add: null },
                columns: [
                  { name: own.period, cell: ({ from, until }) => format.span({ from, until }) },
                  { name: own.measured, cell: ({ metric }) => names[metric] },
                  {
                    name: own.used,
                    isNumber: true,
                    cell: ({ statement: { used } }) => (used === null ? null : format.quantity(used)),
                  },
                  { name: own.cost, isNumber: true, cell: (meter) => format.money(meter.cost) },
                  {
                    name: titles.Invoice,
                    cell: ({ invoice }) => (invoice === null ? null : InvoiceLink(h, words, visit, invoice)),
                  },
                ],
              }),
            ),
          Front(h, {
            key: "metering",
            props: {
              name: "form",
              title: open === null || !isCounting ? null : { reading: own.enter, limit: own.setLimit }[open],
            },
            slots: {
              form:
                open === null
                  ? null
                  : h.div.key(open).children(open === "reading" ? reading() : limiting(limit, currency)),
            },
          }),
        );
      });
    },
  })
  .pipe(Component.provide([GetMetering.layer, ReadUsage.layer, ReportUsage.layer, LimitUsage.layer]));
