/** The forms about one service: its record, its suspension, its password and its cancellation. */
import { Array, Equal, Option, Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { QuestionFields } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { answersOf, Questions, questionsOf } from "#domain/CustomFields";
import { Handover } from "#domain/Holdings";
import { ServiceId } from "#domain/Ids";
import { NewPassword } from "#domain/Password";
import * as Proration from "#domain/Proration";
import { DueDayMove } from "#domain/Renewals";
import { Billing, Cancellation, PanelWork, ServiceEdit, type ServicePlaces, StaffServiceView } from "#domain/Services";
import { OptionalLine } from "#domain/Text";
import { CancelKind, ServiceStatus } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { WorkAtPanel } from "./Panel.ts";
import { RecordGroups } from "./RecordGroups.ts";
import { ServiceFields } from "./ServiceFields.ts";

export class ListPlaces extends UiHttpApi.QueryService<ListPlaces>()("staff/ListPlaces", {
  ...queries,
  group: "staffServices",
  endpoint: "places",
}) {}
class EditService extends UiHttpApi.CommandService<EditService>()("staff/EditService", {
  ...commands,
  group: "staffServices",
  endpoint: "edit",
}) {}
class AnswerFields extends UiHttpApi.CommandService<AnswerFields>()("staff/AnswerServiceFields", {
  ...commands,
  group: "staffServices",
  endpoint: "answer",
}) {}
class MoveDueDay extends UiHttpApi.CommandService<MoveDueDay>()("staff/MoveDueDay", {
  ...commands,
  group: "staffServices",
  endpoint: "moveDueDay",
}) {}
class SetPassword extends UiHttpApi.CommandService<SetPassword>()("staff/SetServicePassword", {
  ...commands,
  group: "staffServices",
  endpoint: "setPassword",
}) {}
class HandOver extends UiHttpApi.CommandService<HandOver>()("staff/HandOverService", {
  ...commands,
  group: "staffServices",
  endpoint: "handOver",
}) {}
class CancelService extends UiHttpApi.CommandService<CancelService>()("staff/CancelService", {
  ...commands,
  group: "staffServices",
  endpoint: "cancel",
}) {}

const EditForm = Form.about("EditForm", Schema.Struct({ id: ServiceId, billing: Billing }), {
  input: ServiceEdit,
  command: EditService,
  // Billing begins anew from the day that is sent, so it is left out if nobody has touched it.
  args: ({ billing, ...values }, { billing: known, id }) => ({
    params: { id },
    payload: billing === undefined || Equal.equals(billing, known) ? values : { ...values, billing },
  }),
});
const filled = Form.filled(ServiceEdit);

const FieldsForm = Form.about("ServiceFieldsForm", ServiceId, {
  input: Schema.Struct({ questions: Questions }),
  command: AnswerFields,
  args: ({ questions }, id) => ({ params: { id }, payload: answersOf(questions) }),
});

const SuspendForm = Form.about("SuspendForm", ServiceId, {
  input: Schema.Struct({ note: OptionalLine }),
  command: WorkAtPanel,
  needs: "services.commands",
  args: ({ note }, id) => ({ params: { id }, payload: PanelWork.cases.Suspend.make({ note }) }),
});

const PasswordForm = Form.about("PasswordForm", ServiceId, {
  input: Schema.Struct({ password: NewPassword }),
  command: SetPassword,
  needs: "services.passwords",
  args: (payload, id) => ({ params: { id }, payload }),
});

const HandoverForm = Form.about("ServiceHandoverForm", ServiceId, {
  input: Handover,
  command: HandOver,
  needs: "services.passwords",
  args: (payload, id) => ({ params: { id }, payload }),
});

const CancelForm = Form.about("CancelForm", ServiceId, {
  input: Cancellation,
  command: CancelService,
  args: (payload, id) => ({ params: { id }, payload }),
});

const MoveForm = Form.about("MoveDueDayForm", ServiceId, {
  input: DueDayMove,
  command: MoveDueDay,
  args: (payload, id) => ({ params: { id }, payload }),
});

const isDay = Schema.is(CalendarDate);

const Message = UiSchema.TaggedEnum({ Finished: {} });
const Events = UiSchema.TaggedEnum({ Finished: {} });

export const ServiceForms = Html.component({
  name: "ServiceForms",
  props: Schema.Struct({
    service: StaffServiceView,
    form: Schema.NullOr(Schema.Literals(["edit", "fields", "handover", "suspend", "password", "cancel", "move"])),
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    places: { query: ListPlaces, args: ({ props: { form } }) => (form === "edit" ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { sales } = texts;
      const own = sales.service;
      const { form: open, service } = h.props;
      const { id } = service;
      const back = StaffRoute.Service.href({ params: { id } });
      const onEmit = { Sent: () => Message.Finished() };

      const editing = (places: ServicePlaces) => {
        const { billing, first } = service;
        return EditForm(h, {
          props: { subject: { id, billing }, initial: filled({ ...service, firstAmount: first.amount }) },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, value } = form.whole;
            const shared = ServiceFields(
              words,
              texts,
              fields,
              { path: "", value, set: (next) => set({ ...value, ...next }) },
              {
                places,
                currency: first.currency,
                firstHint: own.firstHint,
                isAddon: service.parent !== null,
                mayLink: visit.may("services.passwords"),
                stored: service,
              },
            );
            const status = fields.select(fields.cell("status"), {
              label: sales.state,
              options: Array.map(
                // Only what is paid again and again can be paid in full one day.
                Array.filter(
                  ServiceStatus.literals,
                  (each) => each !== "completed" || fields.cell("billing").value?._tag === "Recurring",
                ),
                (each) => ({ value: each, label: vocabulary.serviceStatus[each] }),
              ),
            });
            return fields.sheet(
              h.p(own.editHint),
              ...RecordGroups(fields, sales.enter.groups, { ...shared, what: [status, ...shared.what] }),
              shared.notes,
              fields.finish(common.save, back),
            );
          },
        });
      };

      const handingOver = () =>
        HandoverForm(h, {
          props: { subject: id, initial: { customerId: "" } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(sales.handover.service),
              CustomerField(h, { texts, words }, form, fields.cell("customerId"), { label: sales.handover.customer }),
              fields.finish(sales.handover.submit, back),
            );
          },
        });

      const answering = () =>
        FieldsForm(h, {
          props: { subject: id, initial: { questions: questionsOf(service.fields) } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              ...QuestionFields(h, words, fields, fields.cell("questions"), service.fields),
              fields.finish(common.save, back),
            );
          },
        });

      const suspending = () =>
        SuspendForm(h, {
          props: {
            subject: id,
            initial: { note: service.suspension?._tag === "Staff" ? service.suspension.note : "" },
          },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.text(fields.cell("note"), { label: sales.reason, hint: own.suspendHint }),
              fields.finish(own.suspend, back),
            );
          },
        });

      const choosingPassword = () =>
        PasswordForm(h, {
          props: { subject: id, initial: { password: Redacted.make("") } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.password(fields.cell("password"), {
                label: words.messages.entrance.security.password.next,
                hint: own.passwordHint,
                autocomplete: "off",
              }),
              fields.finish(common.save, back),
            );
          },
        });

      const kinds = visit.may("services.commands") ? CancelKind.literals : CancelKind.pick(["end_of_period"]).literals;

      const cancelling = () =>
        CancelForm(h, {
          props: { subject: id, initial: { kind: "end_of_period", reason: "", stopDomain: false } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const kind = fields.cell("kind");
            const isNow = kind.value === "immediate";
            return fields.form(
              h.p(own.cancelHint),
              fields.select(kind, {
                label: own.when,
                options: Array.map(kinds, (value) => ({ value, label: vocabulary.cancelKind[value] })),
              }),
              service.registration?.autoRenew === true &&
                service.domain !== null &&
                fields.checkbox(fields.cell("stopDomain"), {
                  label: own.stopDomain(words.format.host(service.domain)),
                }),
              fields.area(fields.cell("reason"), { label: sales.reason }),
              isNow &&
                h.p
                  .class("notice notice-bad")
                  .attr("role", "alert")
                  .children(service.panel === null ? own.endConsequence : own.terminateConsequence),
              fields.finish(isNow ? own.cancelNow : own.cancel, back),
            );
          },
        });

      const moving = () =>
        MoveForm(h, {
          props: { subject: id, initial: { day: "" } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const day = fields.cell("day");
            const { anchorDay, cycle, nextDue, recurring } = service;
            const days =
              nextDue !== null && isDay(day.value)
                ? Proration.until(recurring.amount, cycle, nextDue, anchorDay, day.value)
                : Option.none();
            return fields.form(
              h.p(own.moveHint),
              fields.day(day, {
                label: own.newDay,
                hint: Option.match(days, {
                  onNone: () => undefined,
                  onSome: ({ amount }) => own.moveCosts(words.format.money({ ...recurring, amount })),
                }),
              }),
              fields.finish(own.moveNow, back),
            );
          },
        });

      const forms = {
        edit: { title: own.edit, form: () => Loaded(h, words, h.queries.places, editing) },
        fields: { title: texts.titles.CustomFields, form: () => answering() },
        handover: { title: sales.handover.link, form: () => handingOver() },
        suspend: { title: own.suspendTitle, form: () => suspending() },
        password: { title: own.password, form: () => choosingPassword() },
        cancel: { title: own.cancel, form: () => cancelling() },
        move: { title: own.move, form: () => moving() },
      };
      return Front(h, {
        props: { name: "form", title: open === null ? null : forms[open].title },
        slots: { form: open === null ? null : h.div.key(open).children(forms[open].form()) },
      });
    },
  })
  .pipe(
    Component.provide([
      ListPlaces.layer,
      EditService.layer,
      HandOver.layer,
      AnswerFields.layer,
      MoveDueDay.layer,
      WorkAtPanel.layer,
      SetPassword.layer,
      CancelService.layer,
      customerQueries,
    ]),
  );
