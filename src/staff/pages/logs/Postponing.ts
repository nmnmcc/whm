/** Puts off what the daily work will do for one record, or for those that are chosen in the plan. */
import { Array, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import { Chosen, Worked } from "#components/Several";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import {
  isPostponable,
  isSkippable,
  Postponement,
  PostponableId,
  PostponementRefusals,
  ScheduleEntry,
} from "#domain/DailySchedule";

import { commands } from "../../Client.ts";
import { CustomerLink, InvoiceNumber } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { objectName, taskName } from "./Scheduled.ts";

class Postpone extends UiHttpApi.CommandService<Postpone>()("staff/Postpone", {
  ...commands,
  group: "logs",
  endpoint: "postpone",
}) {}

const Way = Schema.Literals(["later", "once"]);

const Input = Schema.Struct({ way: Way, until: CalendarDate.CalendarDate, note: Postponement.fields.note });

const PostponeForm = Form.about("PostponeForm", Schema.NonEmptyArray(PostponableId), {
  input: Input,
  command: Postpone,
  args: ({ note, until, way }, what) => ({ payload: { what, note, until: way === "once" ? null : until } }),
  isFleeting: true,
});

const Message = UiSchema.TaggedEnum({ Sent: { refused: PostponementRefusals } });

export const Postponing = Html.component({
  name: "Postponing",
  props: Schema.Struct({ route: StaffRoute.subset(["Automation"]), entries: Schema.Array(ScheduleEntry) }),
  model: Schema.Null,
  message: Message,
  reads: { chosen: Chosen, words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Sent: ($, { refused }) =>
        $.run(Close.make({ name: "postpone" }).pipe(Command.asNoop)).send(Chosen, Worked({ refused })),
    },
    view: (h) => {
      const { chosen, texts, visit, words } = h.reads;
      const { format } = words;
      const { daily: own } = texts.logs;
      const { plan } = own;
      const { entries, route } = h.props;
      const { postpone } = route.search;
      const those = Array.filter(
        entries,
        ({ id }) => id === postpone || (postpone === "chosen" && Array.contains(chosen ?? [], id)),
      );
      const what = Array.filter(
        Array.map(those, ({ id }) => id),
        isPostponable,
      );
      const [one, ...others] = those;
      if (one === undefined || !Array.isReadonlyArrayNonEmpty(what)) return h.div();
      const last = Array.reduce(others, one.day, (day, other) => CalendarDate.max(day, other.day));

      return Front(h, {
        props: { name: "postpone", title: plan.postpone },
        slots: {
          form: PostponeForm(h, {
            key: Array.join(what, " "),
            props: {
              subject: what,
              initial: { way: "later", until: CalendarDate.addDays(last, 1), note: "" },
              success: null,
            },
            onEmit: { Sent: ({ result }) => Message.Sent({ refused: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                others.length > 0
                  ? Facts(h, [
                      [own.what, format.list(Array.dedupe(Array.map(those, (each) => taskName(words, texts, each))))],
                      [own.subject, own.dueCount(format.count(those.length))],
                    ])
                  : Facts(h, [
                      [own.what, taskName(words, texts, one)],
                      [own.subject, objectName(words, texts, one)],
                      [texts.titles.Customer, CustomerLink(h, words, visit, one.subject.customer)],
                      [
                        texts.titles.Invoice,
                        one.invoice &&
                          h.span
                            .class("row")
                            .children(
                              InvoiceNumber(h, words, visit, one.invoice),
                              one.dueOn !== null &&
                                one.dueOn < words.today &&
                                h.span
                                  .class("late")
                                  .children(
                                    texts.customers.list.late(
                                      format.count(CalendarDate.daysUntil(one.dueOn, words.today)),
                                    ),
                                  ),
                            ),
                      ],
                      [plan.amount, one.amount && format.money(one.amount)],
                      [plan.plannedFor, format.day(one.day)],
                    ]),
                Array.every(those, ({ task }) => isSkippable(task)) &&
                  fields.radios(fields.cell("way"), {
                    label: plan.way,
                    options: [
                      { value: "later", label: plan.postpone },
                      { value: "once", label: plan.once },
                    ],
                  }),
                h.div
                  .class("columns")
                  .children(
                    form.whole.value.way === "later" && fields.day(fields.cell("until"), { label: plan.until }),
                    fields.text(fields.cell("note"), { label: plan.note }),
                  ),
                fields.finish(
                  form.whole.value.way === "later" ? plan.postpone : plan.once,
                  StaffRoute.Automation.href({ search: Struct.omit(route.search, ["postpone"]) }),
                ),
              );
            },
          }),
        },
      });
    },
  })
  .pipe(Component.provide([Postpone.layer, Close.layer]));
