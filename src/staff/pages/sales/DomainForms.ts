/** The forms about one domain: its record, and its name servers. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { nameLanguages } from "#components/domain/NameLanguages";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { RegistrantFields } from "#components/Registrant";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { Delegation, DomainEdit, StaffDomainView } from "#domain/Domains";
import { DomainId } from "#domain/Ids";
import { canHave, RegistrarName } from "#domain/Modules";
import { noNumber } from "#domain/Problem";
import { isInternational } from "#domain/Text";
import { DomainExtra, DomainStatus } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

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

const NameserversForm = Form.about("NameserversForm", DomainId, {
  input: Schema.Struct({ nameservers: Delegation }),
  command: SetNameservers,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });
const Events = UiSchema.TaggedEnum({ Finished: {} });

export const DomainForms = Html.component({
  name: "DomainForms",
  props: Schema.Struct({ domain: StaffDomainView, form: Schema.Literals(["edit", "nameservers"]) }),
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
      const { common, vocabulary } = words.messages;
      const { domains, domain: own, ...sales } = texts.sales;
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
            return fields.form(
              h.p(own.editHint),
              fields.select(fields.cell("status"), {
                label: sales.state,
                options: Array.map(DomainStatus.literals, (value) => ({
                  value,
                  label: vocabulary.domainStatus[value],
                })),
              }),
              fields.optionalSelect(fields.cell("registrar"), {
                label: domains.registrar,
                none: own.byHand,
                options: Array.map(RegistrarName.literals, (value) => ({
                  value,
                  label: moduleName(value, words.messages),
                })),
              }),
              isInternational(domain.name) &&
                fields.optionalSelect(fields.cell("language"), {
                  label: own.language,
                  hint: own.languageHint,
                  none: own.noLanguage,
                  options: nameLanguages(words),
                }),
              fields.optionalDay(fields.cell("expiresOn"), { label: domains.expiresOn }),
              fields.day(fields.cell("nextDue"), { label: sales.nextDue, hint: sales.nextDueHint }),
              domain.premium === null && fields.integer(fields.cell("years"), { label: own.years }),
              fields.amount(fields.cell("agreed"), domain.recurring.currency, {
                label: sales.price,
                hint: sales.agreedHint,
              }),
              domain.premium !== null &&
                fields.decimal(
                  {
                    path: "premiumRenewal",
                    value: form.whole.value.premiumRenewal ?? noNumber,
                    set: (premiumRenewal) => ({ ...form.whole.value, premiumRenewal }),
                  },
                  { label: own.premiumRenewal, hint: own.premiumHint, unit: domain.premium.currency },
                ),
              ...Array.map(
                Array.filter(
                  DomainExtra.literals,
                  (extra) =>
                    canHave(form.whole.value.registrar, extra) ||
                    Array.some(form.whole.value.agreedExtras, (held) => held.extra === extra),
                ),
                (extra) => {
                  const cell = fields.cell("agreedExtras");
                  const others = Array.filter(cell.value, (held) => held.extra !== extra);
                  return fields.optionalAmount(
                    {
                      path: `${cell.path}.${extra}`,
                      value: Option.getOrNull(
                        Option.map(
                          Array.findFirst(cell.value, (held) => held.extra === extra),
                          ({ agreed }) => agreed,
                        ),
                      ),
                      set: (agreed) => cell.set(agreed === null ? others : [...others, { extra, agreed }]),
                    },
                    domain.recurring.currency,
                    { label: own.extraPrice(vocabulary.domainExtra[extra]), hint: own.extraPriceHint },
                  );
                },
              ),
              fields.area(fields.cell("notes"), { label: sales.notes, hint: sales.notesHint }),
              h.fieldset
                .class("stack")
                .children(h.legend(own.registrant), RegistrantFields(h, words, fields, fields.cell("registrant"))),
              fields.finish(common.save, back),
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

      return h.section
        .class("card stack")
        .children(open === "edit" ? h.h2(own.edit) : h.h2(own.nameservers), open === "edit" ? editing() : leading());
    },
  })
  .pipe(Component.provide([EditDomain.layer, SetNameservers.layer]));
