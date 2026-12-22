/** The contacts of a domain, as the registry has them and as they shall be. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DomainId } from "#domain/Ids";
import { ContactsInput, Role } from "#domain/Registrant";

import * as Fields from "../Fields.ts";
import * as Form from "../Form.ts";
import { Loaded } from "../Loaded.ts";
import { RegistrantFields } from "../Registrant.ts";
import { asked, told } from "../RegistrarClient.ts";
import { Words } from "../Words.ts";

class GetContacts extends UiHttpApi.QueryService<GetContacts>()("registrar/GetContacts", {
  ...asked,
  endpoint: "contacts",
}) {}
class SetContacts extends UiHttpApi.CommandService<SetContacts>()("registrar/SetContacts", {
  ...told,
  endpoint: "setContacts",
}) {}

const ContactsForm = Form.about("ContactsForm", DomainId, {
  input: ContactsInput,
  command: SetContacts,
  needs: "services.commands",
  args: (payload, id) => ({ params: { id }, payload }),
});

const others = Role.pick(["admin", "tech", "billing"]).literals;

export const Contacts = Html.component({
  name: "DomainContacts",
  props: Schema.Struct({ id: DomainId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { contacts: { query: GetContacts, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { common, registry } = words.messages;
      const own = registry.contacts;
      return Loaded(h, words, h.queries.contacts, ({ contacts, hasOthers }) =>
        ContactsForm(h, {
          props: { subject: h.props.id, initial: contacts, success: own.saved },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(own.hint),
              h.fieldset
                .class("stack")
                .children(
                  h.legend(h.h2(own.role.registrant)),
                  RegistrantFields(h, words, fields, fields.cell("registrant")),
                ),
              ...Array.map(hasOthers ? others : [], (role) => {
                const cell = fields.cell(role);
                const contact = cell.value;
                return h.fieldset
                  .key(role)
                  .class("stack")
                  .children(
                    h.legend(h.h2(own.role[role])),
                    fields.checkbox(
                      {
                        path: `${role}.isOther`,
                        value: contact !== null,
                        set: (isOther) => cell.set(isOther ? form.whole.value.registrant : null),
                      },
                      { label: own.other[role] },
                    ),
                    contact !== null && RegistrantFields(h, words, fields, { ...cell, value: contact }),
                  );
              }),
              fields.submit(common.save),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetContacts.layer, SetContacts.layer]));
