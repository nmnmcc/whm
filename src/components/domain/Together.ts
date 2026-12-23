/** What is done with many domains at once, those that are ticked in a list, and how it went with each. */
import { Array, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Delegation, DomainEntry, DomainOutcome, type DomainsChange, ManyDomains } from "#domain/Domains";
import { Refused } from "#domain/Errors";
import { Registrant } from "#domain/Registrant";
import { refusalText } from "#localization/Refusals";

import * as Action from "../Action.ts";
import * as Fields from "../Fields.ts";
import * as Form from "../Form.ts";
import { Loaded } from "../Loaded.ts";
import { RegistrantFields } from "../Registrant.ts";
import { asked, told } from "../RegistrarClient.ts";
import { Unfold } from "../Unfold.ts";
import { Words } from "../Words.ts";

class ChangeMany extends UiHttpApi.CommandService<ChangeMany>()("registrar/ChangeMany", {
  ...told,
  endpoint: "changeMany",
}) {}
class GetContacts extends UiHttpApi.QueryService<GetContacts>()("registrar/GetFirstContacts", {
  ...asked,
  endpoint: "contacts",
}) {}

/** What a button alone does with the ticked domains. */
const changes = {
  lock: { _tag: "Lock", isLocked: true },
  unlock: { _tag: "Lock", isLocked: false },
  autoOn: { _tag: "AutoRenew", isAutomatic: true },
  autoOff: { _tag: "AutoRenew", isAutomatic: false },
} as const satisfies Record<string, DomainsChange>;
const Pressed = Schema.Literals(["lock", "unlock", "autoOn", "autoOff"]);

const ChangeButton = Action.make("ChangeButton", Schema.Struct({ ids: ManyDomains, change: Pressed }), {
  command: ChangeMany,
  needs: "services.commands",
  args: ({ change, ids }) => ({ payload: { ids, change: changes[change] } }),
});

const NameserversForm = Form.about("ManyNameservers", ManyDomains, {
  input: Schema.Struct({ nameservers: Delegation }),
  command: ChangeMany,
  needs: "services.commands",
  args: ({ nameservers }, ids) => ({ payload: { ids, change: { _tag: "Nameservers" as const, nameservers } } }),
});

const ContactsForm = Form.about("ManyContacts", ManyDomains, {
  input: Schema.Struct({ registrant: Registrant }),
  command: ChangeMany,
  needs: "services.commands",
  args: ({ registrant }, ids) => ({
    payload: {
      ids,
      change: { _tag: "Contacts" as const, contacts: { registrant, admin: null, tech: null, billing: null } },
    },
  }),
});

const Message = UiSchema.TaggedEnum({ Done: { outcomes: Schema.Array(DomainOutcome) } });

const finished = ({ result }: { readonly result: ReadonlyArray<DomainOutcome> }) => Message.Done({ outcomes: result });

/** The domains that are ticked, with what can be done with each of them together with the others. */
const Ticked = Schema.Array(Schema.Struct(Struct.pick(DomainEntry.fields, ["id", "name", "together"])));

export const Together = Html.component({
  name: "Together",
  props: Schema.Struct({ domains: Ticked }),
  model: Schema.Struct({ outcomes: Schema.NullOr(Schema.Array(DomainOutcome)) }),
  message: Message,
  reads: { words: Words },
  queries: {
    contacts: {
      query: GetContacts,
      // The first of them says how the form begins.
      args: ({ props: { domains } }) =>
        Option.getOrUndefined(
          Option.map(
            Array.findFirst(domains, ({ together }) => Array.contains(together, "contacts")),
            ({ id }) => ({ params: { id } }),
          ),
        ),
    },
  },
})
  .make({
    init: () => ({ outcomes: null }),
    update: { Done: (_, { outcomes }) => ({ outcomes }) },
    view: (h, { outcomes }) => {
      const { words } = h.reads;
      const { format } = words;
      const { registry } = words.messages;
      const own = registry.together;
      const { domains } = h.props;
      const ids = Array.map(domains, Struct.get("id"));
      const can = (action: (typeof domains)[number]["together"][number]) =>
        Array.some(domains, ({ together }) => Array.contains(together, action));
      const button = (
        change: typeof Pressed.Type,
        label: string,
        doubt?: { readonly question: string; readonly consequence: string },
      ) =>
        ChangeButton(h, {
          key: change,
          props: { subject: { ids, change }, label, ...(doubt === undefined ? {} : { doubt }) },
          onEmit: { Done: finished },
        });
      const refused = Array.flatMap(outcomes ?? [], ({ id, name, refused: why }) =>
        why === null ? [] : [{ id, name, why: refusalText(new Refused(why), words.messages) }],
      );

      return h.section.class("stack").children(
        h.h2(own.title),
        h.p.class("faint").children(own.ticked(format.number(domains.length))),
        h.div
          .class("row")
          .children(
            can("lock") && button("lock", own.lock),
            can("unlock") &&
              button("unlock", own.unlock, { question: own.unlockQuestion, consequence: own.unlockConsequence }),
            button("autoOn", own.autoOn),
            button("autoOff", own.autoOff, { question: own.autoOffQuestion, consequence: own.autoOffConsequence }),
          ),
        can("nameservers") &&
          Unfold(
            h,
            own.nameservers,
            NameserversForm(h, {
              props: { subject: ids, initial: { nameservers: [] } },
              onEmit: { Sent: finished },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return fields.form(
                  fields.lines(fields.cell("nameservers"), {
                    label: own.nameservers,
                    hint: own.nameserversHint,
                    rows: 4,
                  }),
                  fields.save(),
                );
              },
            }),
          ),
        can("contacts") &&
          Unfold(
            h,
            own.registrant,
            Loaded(h, words, h.queries.contacts, ({ contacts }) =>
              ContactsForm(h, {
                props: { subject: ids, initial: { registrant: contacts.registrant } },
                onEmit: { Sent: finished },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    h.p(own.registrantHint),
                    RegistrantFields(h, words, fields, fields.cell("registrant")),
                    fields.save(),
                  );
                },
              }),
            ),
          ),
        h.div
          .attr("role", "status")
          .children(
            outcomes !== null &&
              h.div
                .class("stack")
                .children(
                  h.p(own.done(format.number(outcomes.length - refused.length))),
                  refused.length > 0 &&
                    h.div(
                      h.p(own.notDone),
                      h.ul(
                        ...Array.map(refused, ({ id, name, why }) =>
                          h.li.key(id).children(own.because(format.host(name), why)),
                        ),
                      ),
                    ),
                ),
          ),
      );
    },
  })
  .pipe(Component.provide([ChangeMany.layer, GetContacts.layer]));
