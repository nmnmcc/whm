/** What the use of a service costs: what this month comes to until now, what the months before did, and its limit. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { SettingLines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { limitFields, limitIn, PastMeters, RunningMeters } from "#components/Metering";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { UsageLimit } from "#domain/Metering";
import { OwnServiceView } from "#domain/Services";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Visit } from "../../Visit.ts";
import { hrefOf, visit } from "./Address.ts";
import { GetMetering } from "./Queries.ts";
import { rightsOf } from "./Rights.ts";

class LimitUsage extends UiHttpApi.CommandService<LimitUsage>()("customer/LimitUsage", {
  ...commands,
  group: "services",
  endpoint: "limitUsage",
}) {}
const LimitForm = Form.about("UsageLimitForm", ServiceId, {
  input: Schema.Struct({ limit: Schema.NullOr(UsageLimit) }),
  command: LimitUsage,
  args: ({ limit }, id) => ({ params: { id }, payload: limit }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });

export const Metering = Html.component({
  name: "Metering",
  props: Schema.Struct({
    service: OwnServiceView,
    /** Whether the form with its limit is open. */
    isLimiting: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, visit: Visit },
  queries: { use: { query: GetMetering, args: ({ props: { service } }) => ({ params: { id: service.id } }) } },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.run(visit($.props.service, "usage").pipe(Command.asNoop)) },
    view: (h) => {
      const { visit: reader, words } = h.reads;
      const { common, metering: own } = words.messages;
      const { isLimiting, service } = h.props;
      const rights = rightsOf(reader, service);
      const maySee = rights.may("billing");
      return Loaded(h, words, h.queries.use, (use) => {
        const { cost, limit, past, running } = use;
        const { currency } = cost;
        const isCounting = Array.isReadonlyArrayNonEmpty(running);
        return h.div.class("stack stack-l").children(
          isCounting &&
            Part(
              h,
              { title: own.title },
              RunningMeters(h, words, use),
              SettingLines(h, [
                {
                  key: "limit",
                  name: own.limit,
                  about: limitIn(words, currency, limit),
                  end:
                    rights.may("services.change") &&
                    h.a.attr("href", hrefOf(service, "usage", { form: "limit" })).children(own.setLimit),
                },
              ]),
            ),
          Array.isReadonlyArrayNonEmpty(past) &&
            Part(
              h,
              { title: own.past },
              PastMeters(h, words, past, ({ id, number }) =>
                maySee ? h.a.attr("href", CustomerRoute.Invoice.href({ params: { id } })).children(number) : number,
              ),
            ),
          Front(h, {
            key: "limit",
            props: { name: "form", title: isLimiting && isCounting ? own.setLimit : null },
            slots: {
              form:
                isLimiting &&
                LimitForm(h, {
                  props: { subject: service.id, initial: { limit } },
                  onEmit: { Sent: () => Message.Finished() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      ...limitFields(words, fields, fields.cell("limit"), currency),
                      fields.finish(common.save, hrefOf(service, "usage")),
                    );
                  },
                }),
            },
          }),
        );
      });
    },
  })
  .pipe(Component.provide([GetMetering.layer, LimitUsage.layer]));
