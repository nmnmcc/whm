/** The forms about one service: its record, its suspension, its password and its cancellation. */
import { Array, Equal, Option, pipe, Redacted, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { WayField } from "#components/PayMethods";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { Cycle, isRecurring } from "#domain/Cycle";
import { ServiceId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import { NewPassword } from "#domain/Password";
import { noNumber } from "#domain/Problem";
import * as Proration from "#domain/Proration";
import { DueDayMove } from "#domain/Renewals";
import { Billing, Cancellation, PanelWork, ServiceEdit, type ServicePlaces, StaffServiceView } from "#domain/Services";
import { OptionalLine } from "#domain/Text";
import { CancelKind, ServiceStatus } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { WorkAtPanel } from "./Panel.ts";

class ListPlaces extends UiHttpApi.QueryService<ListPlaces>()("staff/ListPlaces", {
  ...queries,
  group: "staffServices",
  endpoint: "places",
}) {}
class EditService extends UiHttpApi.CommandService<EditService>()("staff/EditService", {
  ...commands,
  group: "staffServices",
  endpoint: "edit",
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
class CancelService extends UiHttpApi.CommandService<CancelService>()("staff/CancelService", {
  ...commands,
  group: "staffServices",
  endpoint: "cancel",
}) {}

/** How a service is billed until someone changes it. */
const billingOf = ({ agreed, cycle, nextDue }: StaffServiceView): Billing | undefined =>
  isRecurring(cycle)
    ? nextDue === null
      ? undefined
      : { _tag: "Recurring", cycle, amount: agreed, nextDue }
    : { _tag: "Once", cycle };

const EditForm = Form.about("EditForm", Schema.Struct({ id: ServiceId, billing: Schema.UndefinedOr(Billing) }), {
  input: ServiceEdit,
  command: EditService,
  // Billing begins anew from the day that is sent, so it is left out if nobody has touched it.
  args: ({ billing, ...values }, { billing: known, id }) => ({
    params: { id },
    payload: billing === undefined || Equal.equals(billing, known) ? values : { ...values, billing },
  }),
});
const filled = Form.filled(ServiceEdit);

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

type Edited = typeof ServiceEdit.Encoded;

export const ServiceForms = Html.component({
  name: "ServiceForms",
  props: Schema.Struct({
    service: StaffServiceView,
    form: Schema.Literals(["edit", "suspend", "password", "cancel", "move"]),
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
  queries: {
    places: { query: ListPlaces, args: ({ props: { form } }) => (form === "edit" ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { sales, titles } = texts;
      const own = sales.service;
      const { form: open, service } = h.props;
      const { id } = service;
      const back = StaffRoute.Service.href({ params: { id } });
      const onEmit = { Sent: () => Message.Finished() };

      /** How it is billed: how often, and unless that is once, how much from which day on. */
      const billingFields = (
        fields: Fields.Fields<typeof Message.Type, Edited>,
        cell: Form.Cell<Edited["billing"], Edited>,
        currency: Currency,
      ) => {
        const { value } = cell;
        const known = value?._tag === "Recurring" ? value : { amount: noNumber, nextDue: "" };
        const cycle: Form.Cell<string, Edited> = {
          path: `${cell.path}.cycle`,
          value: value?.cycle ?? "",
          set: (key) =>
            pipe(
              Array.findFirst(Cycle.literals, (each) => each === key),
              Option.match({
                onNone: () => cell.set(value),
                onSome: (chosen) =>
                  cell.set(
                    isRecurring(chosen)
                      ? { _tag: "Recurring", cycle: chosen, amount: known.amount, nextDue: known.nextDue }
                      : { _tag: "Once", cycle: chosen },
                  ),
              }),
            ),
        };
        const recurring = value?._tag === "Recurring" ? { ...cell, value } : null;
        return [
          fields.select(cycle, {
            label: own.cycle,
            options: Array.map(Cycle.literals, (each) => ({ value: each, label: vocabulary.cycle[each] })),
          }),
          recurring !== null &&
            fields.amount(Form.at(recurring, "amount"), currency, { label: sales.price, hint: sales.agreedHint }),
          recurring !== null &&
            fields.day(Form.at(recurring, "nextDue"), { label: sales.nextDue, hint: sales.nextDueHint }),
        ];
      };

      const editing = ({ products, servers }: ServicePlaces) => {
        const billing = billingOf(service);
        return EditForm(h, {
          props: {
            subject: { id, billing },
            initial: filled({ ...service, ...(billing === undefined ? {} : { billing }) }),
          },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const product = fields.cell("productId");
            const panel = pipe(
              Array.findFirst(products, (each) => each.id === product.value),
              Option.match({ onNone: () => null, onSome: ({ module }) => module }),
            );
            return fields.form(
              h.p(own.editHint),
              fields.select(fields.cell("status"), {
                label: sales.state,
                options: Array.map(ServiceStatus.literals, (value) => ({
                  value,
                  label: vocabulary.serviceStatus[value],
                })),
              }),
              fields.select(product, {
                label: titles.Product,
                options: Array.map(products, ({ id: value, name }) => ({ value, label: words.translate(name) })),
              }),
              // An account can only be at a server with the panel that its product is for.
              fields.optionalSelect(fields.cell("serverId"), {
                label: titles.Server,
                options: Array.map(
                  Array.filter(servers, ({ id: server, module }) => module === panel || server === service.serverId),
                  ({ id: value, name }) => ({ value, label: name }),
                ),
              }),
              fields.optionalText(fields.cell("domain"), { label: titles.Domain }),
              fields.text(fields.cell("username"), { label: sales.username }),
              fields.secret(fields.cell("password"), {
                label: own.storedPassword,
                isStored: service.hasPassword,
              }),
              fields.text(fields.cell("ip"), { label: sales.ip }),
              ...billingFields(fields, fields.cell("billing"), service.recurring.currency),
              fields.checkbox(fields.cell("overdueExempt"), { label: own.overdueExempt }),
              WayField(fields, words, fields.cell("gateway")),
              fields.area(fields.cell("notes"), { label: sales.notes, hint: sales.notesHint }),
              fields.finish(common.save, back),
            );
          },
        });
      };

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

      const cancelling = () =>
        CancelForm(h, {
          props: { subject: id, initial: { kind: "end_of_period", reason: "" } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const kind = fields.cell("kind");
            const isNow = kind.value === "immediate";
            return fields.form(
              h.p(own.cancelHint),
              fields.select(kind, {
                label: own.when,
                options: Array.map(CancelKind.literals, (value) => ({ value, label: vocabulary.cancelKind[value] })),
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

      return h.section.class("card stack").children(
        ...{
          edit: () => [h.h2(own.edit), Loaded(h, words, h.queries.places, editing)] as const,
          suspend: () => [h.h2(own.suspendTitle), suspending()] as const,
          password: () => [h.h2(own.password), choosingPassword()] as const,
          cancel: () => [h.h2(own.cancel), cancelling()] as const,
          move: () => [h.h2(own.move), moving()] as const,
        }[open](),
      );
    },
  })
  .pipe(
    Component.provide([
      ListPlaces.layer,
      EditService.layer,
      MoveDueDay.layer,
      WorkAtPanel.layer,
      SetPassword.layer,
      CancelService.layer,
    ]),
  );
