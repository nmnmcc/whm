/**
 * The name servers of a domain: what its registrar says, or else what was
 * entered here, or else what everyone finds. They are changed in front of the
 * page, where those of the host are entered with one press.
 */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Hosts } from "#components/Hosts";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { Delegation, DomainView } from "#domain/Domains";
import { DomainId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetDomainLook, GetInformation } from "./Queries.ts";

class SetNameservers extends UiHttpApi.CommandService<SetNameservers>()("customer/SetNameservers", {
  ...commands,
  group: "domains",
  endpoint: "setNameservers",
}) {}

const NameserversForm = Form.about("NameserversForm", DomainId, {
  input: Schema.Struct({ nameservers: Delegation }),
  command: SetNameservers,
  args: (payload, id) => ({ params: { id }, payload }),
});

const { Domain: address } = Router.navigable(CustomerRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Nameservers = Html.component({
  name: "Nameservers",
  props: Schema.Struct({
    ...Struct.pick(DomainView.fields, ["actions", "id", "nameservers", "hostNameservers"]),
    /** Whether the form is open. */
    isChanging: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    information: {
      query: GetInformation,
      // Where there is no registrar, nobody could tell.
      args: ({ props: { actions, id } }) => (Array.contains(actions, "lock") ? { params: { id } } : undefined),
    },
    look: {
      query: GetDomainLook,
      args: ({ props: { id }, reads: { visit } }) => (visit.site.looksAtDomains ? { params: { id } } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push({ params: { id: $.props.id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, registry } = words.messages;
      const { nameservers: own } = texts.domains;
      const { actions, hostNameservers, id, isChanging, nameservers } = h.props;
      const mayChange = Array.contains(actions, "nameservers");
      const told = AsyncResult.value(h.queries.information).pipe(Option.map(Struct.get("nameservers")));
      const seen = AsyncResult.value(h.queries.look).pipe(Option.map((look) => look?.nameservers ?? []));
      const known = Option.getOrElse(
        Array.findFirst([...Option.toArray(told), nameservers, ...Option.toArray(seen)], Array.isReadonlyArrayNonEmpty),
        () => [],
      );
      const page = CustomerRoute.Domain.href({ params: { id } });
      const written = (hosts: typeof known) => ({ nameservers: Array.map(hosts, words.format.host) });

      const form = NameserversForm(h, {
        props: { subject: id, initial: written(known) },
        onEmit: { Sent: () => Message.Saved() },
        view: (parts) => {
          const fields = Fields.of(h, words, parts);
          return fields.form(
            fields.lines(fields.cell("nameservers"), { label: own.names, hint: own.hint, rows: 4 }),
            Array.isReadonlyArrayNonEmpty(hostNameservers) &&
              h.div.children(fields.changes(own.ours, written(hostNameservers), "dns")),
            fields.finish(common.save, page),
          );
        },
      });

      return Part(
        h,
        {
          title: own.title,
          more:
            mayChange &&
            LinkButton(h, {
              label: own.change,
              color: "text",
              href: CustomerRoute.Domain.href({ params: { id }, search: { edit: "nameservers" } }),
            }),
        },
        Array.isReadonlyArrayEmpty(known) ? h.p(own.unknown) : Hosts(h, words, known),
        Array.contains(actions, "hosts") &&
          h.p(
            h.a
              .attr("href", CustomerRoute.DomainPart.href({ params: { id, part: "hosts" } }))
              .children(registry.part.hosts),
          ),
        Front(h, { props: { title: isChanging && mayChange ? own.change : null, name: "edit" }, slots: { form } }),
      );
    },
  })
  .pipe(Component.provide([GetInformation.layer, GetDomainLook.layer, SetNameservers.layer]));
