/** The name servers that are called like a domain itself. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DomainId } from "#domain/Ids";
import { HostName } from "#domain/Text";
import { HostInput, HostLabel } from "#domain/Zone";

import * as Action from "../Action.ts";
import * as Fields from "../Fields.ts";
import * as Form from "../Form.ts";
import { Loaded } from "../Loaded.ts";
import { Part } from "../Record.ts";
import { asked, told } from "../RegistrarClient.ts";
import { Table } from "../Table.ts";
import { Words } from "../Words.ts";

class GetHosts extends UiHttpApi.QueryService<GetHosts>()("registrar/GetHosts", { ...asked, endpoint: "hosts" }) {}
class SetHost extends UiHttpApi.CommandService<SetHost>()("registrar/SetHost", { ...told, endpoint: "setHost" }) {}
class RemoveHost extends UiHttpApi.CommandService<RemoveHost>()("registrar/RemoveHost", {
  ...told,
  endpoint: "removeHost",
}) {}

const HostForm = Form.about("HostForm", DomainId, {
  input: HostInput,
  command: SetHost,
  needs: "services.commands",
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});
/** Where the registrar has no list, people say which one is to be deleted. */
const RemovalForm = Form.about("HostRemovalForm", DomainId, {
  input: Schema.Struct({ label: HostLabel }),
  command: RemoveHost,
  needs: "services.commands",
  args: ({ label }, id) => ({ params: { id, label } }),
  isOnceOnly: true,
});
const RemoveButton = Action.make("RemoveHostButton", Schema.Struct({ id: DomainId, label: HostLabel }), {
  command: RemoveHost,
  needs: "services.commands",
  args: (params) => ({ params }),
});

export const Hosts = Html.component({
  name: "DomainHosts",
  props: Schema.Struct({ id: DomainId, name: HostName }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { hosts: { query: GetHosts, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { id, name } = h.props;
      const { common, registry } = words.messages;
      const own = registry.hosts;
      const domain = words.format.host(name);

      return h.div.class("beside").children(
        Loaded(h, words, h.queries.hosts, ({ hosts }) =>
          hosts === null
            ? Part(
                h,
                { title: own.removal },
                RemovalForm(h, {
                  props: { subject: id, initial: { label: "" }, success: own.removed },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      h.p(own.noList),
                      fields.text(fields.cell("label"), { label: own.name, unit: `.${domain}` }),
                      fields.submit(common.remove),
                    );
                  },
                }),
              )
            : Part(
                h,
                { title: own.list },
                Table(h, words, {
                  rows: hosts,
                  key: ({ label }) => label,
                  empty: { text: own.none, add: null },
                  columns: [
                    { name: own.name, cell: ({ label }) => h.code(`${label}.${domain}`) },
                    {
                      name: own.addresses,
                      cell: ({ addresses }) =>
                        h.div.children(
                          ...Array.map(addresses, (address) => h.div.key(address).children(h.code(address))),
                        ),
                    },
                    {
                      name: null,
                      cell: ({ label }) =>
                        RemoveButton(h, {
                          key: label,
                          props: {
                            subject: { id, label },
                            label: common.remove,
                            look: "text",
                            doubt: { question: own.question(`${label}.${domain}`), consequence: own.consequence },
                          },
                        }),
                    },
                  ],
                }),
              ),
        ),
        Part(
          h,
          { title: own.add },
          HostForm(h, {
            props: { subject: id, initial: { label: "", addresses: [] }, success: own.saved },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("label"), { label: own.name, hint: own.labelHint, unit: `.${domain}` }),
                fields.lines(fields.cell("addresses"), { label: own.addressLines, hint: own.addressHint }),
                fields.submit(common.save),
              );
            },
          }),
        ),
      );
    },
  })
  .pipe(Component.provide([GetHosts.layer, SetHost.layer, RemoveHost.layer]));
