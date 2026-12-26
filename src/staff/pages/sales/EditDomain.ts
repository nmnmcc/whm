/** The record of a domain beside what its registrar has. */
import { Array, Equal, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { explain, type Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { DomainBadge } from "#components/Status";
import { Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { DomainEdit, type Information } from "#domain/Domains";
import { DomainId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { DomainLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { DomainFields } from "./DomainFields.ts";
import { GetDomain } from "./GetDomain.ts";
import { RecordTable } from "./RecordTable.ts";
import { GetInformation } from "./Registrar.ts";

class ChangeRecord extends UiHttpApi.CommandService<ChangeRecord>()("staff/EditDomain", {
  ...commands,
  group: "staffDomains",
  endpoint: "edit",
}) {}

const Edited = Schema.Struct({ ...DomainEdit.fields, nextDue: CalendarDate });
const filled = Form.filled(Edited);

const EditForm = Form.about("DomainForm", Schema.Struct({ id: DomainId, nextDue: CalendarDate }), {
  input: Edited,
  command: ChangeRecord,
  // Billing begins anew from the day that is sent, so it is left out if nobody has touched it.
  args: ({ nextDue, ...values }, { id, nextDue: known }) => ({
    params: { id },
    payload: nextDue === known ? values : { ...values, nextDue },
  }),
});

/** Asks the registrar once more, such as after somebody has put something right there. */
const AskAgain = Command.make("AskRegistrarAgain", { args: { id: DomainId } }, ({ id }) =>
  GetInformation.invalidate({ params: { id } }),
);

/** What the registrar says, if there is one that can be asked. */
const Told = Html.component({
  name: "ToldByRegistrar",
  props: Schema.Struct({ id: DomainId, isAsked: Schema.Boolean }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    information: {
      query: GetInformation,
      args: ({ props: { id, isAsked } }) => (isAsked ? { params: { id } } : undefined),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ information: p.queries.information }),
});

const Message = UiSchema.TaggedEnum({ Saved: {}, AskedAgain: {} });

const { Domain: address } = Router.navigable(StaffRoute);

export const EditDomain = Html.component({
  name: "EditDomain",
  props: Schema.Struct({ route: StaffRoute.subset(["EditDomain"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { domain: { query: GetDomain, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      AskedAgain: ($) => $.run(AskAgain.make($.props.route.params).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { vocabulary } = words.messages;
      const { format } = words;
      const { frame, sales, titles } = texts;
      const { domain: own, domains, records } = sales;
      return LoadedPage(h, words, h.queries.domain, (domain) => {
        const { id, nextDue, premium, recurring } = domain;
        const isAsked = Array.contains(domain.actions, "sync");
        const editing = (information: AsyncResult.AsyncResult<Information, Failure>) => {
          const known = Option.getOrNull(AsyncResult.value(information));
          const silence = AsyncResult.isFailure(information) ? Option.getOrNull(AsyncResult.error(information)) : null;
          return EditForm(h, {
            key: id,
            props: {
              subject: { id, nextDue },
              initial: filled({ ...domain, ...(premium === null ? {} : { premiumRenewal: premium.renewal }) }),
            },
            onEmit: { Sent: () => Message.Saved() },
            view: (within) => {
              const fields = Fields.of(h, words, within);
              const shared = DomainFields(h, words, texts, fields, within.whole, {
                name: domain.name,
                currency: recurring.currency,
                premium,
              });
              const status = fields.cell("status");
              const expiresOn = fields.cell("expiresOn");
              return fields.sections(
                Part(
                  h,
                  {
                    title: domains.registrar,
                    more: isAsked && Button(h, { label: records.again, look: "text", onPress: Message.AskedAgain() }),
                  },
                  silence !== null && h.p.class("notice notice-bad").children(explain(silence, words)),
                  RecordTable(
                    h,
                    words,
                    texts,
                    domains.registrar,
                    { name: domains.registrar, field: shared.registrar },
                    {
                      name: sales.state,
                      field: shared.status,
                      ...(known === null
                        ? {}
                        : {
                            there: vocabulary.domainStatus[known.status],
                            isSame: status.value === known.status,
                            adopting: fields.changes(records.adopt, status.set(known.status)),
                          }),
                    },
                    {
                      name: domains.expiresOn,
                      field: shared.expiresOn,
                      ...(known === null || known.expiresOn === null
                        ? {}
                        : {
                            there: format.day(known.expiresOn),
                            isSame: Equal.equals(expiresOn.value, known.expiresOn),
                            adopting: fields.changes(records.adopt, expiresOn.set(known.expiresOn)),
                          }),
                    },
                    shared.years !== false && { name: own.years, field: shared.years },
                    shared.language !== false && { name: words.messages.registry.nameLanguage, field: shared.language },
                  ),
                ),
                h.div
                  .class("parts")
                  .children(
                    Part(
                      h,
                      { title: frame.areas.billing },
                      h.div.class("columns columns-s").children(shared.nextDue, ...shared.money),
                      shared.notes,
                    ),
                    shared.registrant,
                  ),
                fields.save(),
              );
            },
          });
        };

        return Page(h, {
          props: { title: titles.EditDomain },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: DomainBadge(h, words, domain.status),
                about: DomainLink(h, words, visit, domain),
              }),
              h.p.class("notice").children(own.editHint),
              Told(h, { props: { id, isAsked }, view: ({ information }) => editing(information) }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetDomain.layer, GetInformation.layer, ChangeRecord.layer]));
