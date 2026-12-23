/** The forms about one domain: its record, its name servers, and what its registry asks. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { QuestionFields } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { answersOf, Questions, questionsOf } from "#domain/CustomFields";
import { Delegation, DomainEdit, StaffDomainView } from "#domain/Domains";
import { Handover } from "#domain/Holdings";
import { DomainId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { DomainFields } from "./DomainFields.ts";
import { RecordGroups } from "./RecordGroups.ts";

class EditDomain extends UiHttpApi.CommandService<EditDomain>()("staff/EditDomain", {
  ...commands,
  group: "staffDomains",
  endpoint: "edit",
}) {}
class SetNameservers extends UiHttpApi.CommandService<SetNameservers>()("staff/SetNameservers", {
  ...commands,
  group: "staffDomains",
  endpoint: "setNameservers",
}) {}

class HandOver extends UiHttpApi.CommandService<HandOver>()("staff/HandOverDomain", {
  ...commands,
  group: "staffDomains",
  endpoint: "handOver",
}) {}
class AnswerRegistry extends UiHttpApi.CommandService<AnswerRegistry>()("staff/AnswerRegistry", {
  ...commands,
  group: "staffDomains",
  endpoint: "answerRegistry",
}) {}

const Edited = Schema.Struct({ ...DomainEdit.fields, nextDue: CalendarDate });
const filled = Form.filled(Edited);

const EditForm = Form.about("DomainForm", Schema.Struct({ id: DomainId, nextDue: CalendarDate }), {
  input: Edited,
  command: EditDomain,
  // Billing begins anew from the day that is sent, so it is left out if nobody has touched it.
  args: ({ nextDue, ...values }, { id, nextDue: known }) => ({
    params: { id },
    payload: nextDue === known ? values : { ...values, nextDue },
  }),
});

const HandoverForm = Form.about("DomainHandoverForm", DomainId, {
  input: Handover,
  command: HandOver,
  needs: "services.passwords",
  args: (payload, id) => ({ params: { id }, payload }),
});

const NameserversForm = Form.about("NameserversForm", DomainId, {
  input: Schema.Struct({ nameservers: Delegation }),
  command: SetNameservers,
  needs: "services.commands",
  args: (payload, id) => ({ params: { id }, payload }),
});

const RegistryForm = Form.about("RegistryForm", DomainId, {
  input: Schema.Struct({ questions: Questions }),
  command: AnswerRegistry,
  needs: "services.commands",
  args: ({ questions }, id) => ({ params: { id }, payload: { answers: answersOf(questions) } }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });
const Events = UiSchema.TaggedEnum({ Finished: {} });

export const DomainForms = Html.component({
  name: "DomainForms",
  props: Schema.Struct({
    domain: StaffDomainView,
    form: Schema.NullOr(Schema.Literals(["edit", "handover", "nameservers", "registry"])),
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { domain: own, ...sales } = texts.sales;
      const { domain, form: open } = h.props;
      const { id } = domain;
      const back = StaffRoute.Domain.href({ params: { id } });
      const onEmit = { Sent: () => Message.Finished() };

      const editing = () =>
        EditForm(h, {
          props: {
            subject: { id, nextDue: domain.nextDue },
            initial: filled({
              ...domain,
              ...(domain.premium === null ? {} : { premiumRenewal: domain.premium.renewal }),
            }),
          },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const shared = DomainFields(h, words, texts, fields, form.whole, {
              name: domain.name,
              currency: domain.recurring.currency,
              premium: domain.premium,
            });
            const { groups } = sales.enter;
            return fields.sheet(
              h.p(own.editHint),
              ...RecordGroups(fields, { ...groups, where: groups.managed }, shared),
              shared.registrant,
              shared.notes,
              fields.finish(common.save, back),
            );
          },
        });

      const handingOver = () =>
        HandoverForm(h, {
          props: { subject: id, initial: { customerId: "" } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(sales.handover.domain),
              CustomerField(h, { texts, words }, form, fields.cell("customerId"), { label: sales.handover.customer }),
              fields.finish(sales.handover.submit, back),
            );
          },
        });

      const leading = () =>
        NameserversForm(h, {
          props: { subject: id, initial: { nameservers: domain.nameservers } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.lines(fields.cell("nameservers"), {
                label: own.nameservers,
                hint: own.nameserversHint,
                rows: 4,
              }),
              fields.finish(common.save, back),
            );
          },
        });

      const answering = () =>
        RegistryForm(h, {
          props: { subject: id, initial: { questions: questionsOf(domain.registryFields) } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const fixed = Array.filter(domain.registryFields, ({ isChangeable }) => !isChangeable);
            return fields.form(
              h.p(own.registry.hint),
              Array.isReadonlyArrayNonEmpty(fixed) &&
                h.p.children(
                  own.registry.fixed(words.format.list(Array.map(fixed, ({ name }) => words.translate(name)))),
                ),
              ...QuestionFields(h, words, fields, fields.cell("questions"), domain.registryFields),
              fields.finish(common.save, back),
            );
          },
        });

      const forms = {
        edit: { title: own.edit, form: () => editing() },
        handover: { title: sales.handover.link, form: () => handingOver() },
        nameservers: { title: own.nameservers, form: () => leading() },
        registry: { title: own.registry.edit, form: () => answering() },
      };
      return Front(h, {
        props: { name: "form", title: open === null ? null : forms[open].title },
        slots: { form: open === null ? null : h.div.key(open).children(forms[open].form()) },
      });
    },
  })
  .pipe(
    Component.provide([EditDomain.layer, HandOver.layer, SetNameservers.layer, AnswerRegistry.layer, customerQueries]),
  );
