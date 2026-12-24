/** The name servers of a domain, and whether others would answer the same as those that it has. */
import { Array, Equal, Number, Option, Schema, SchemaGetter, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { Delegation } from "#domain/Domains";
import { DomainId } from "#domain/Ids";
import { OwnDomainView } from "#domain/OwnDomains";
import { addressIn } from "#domain/Site";

import { addresses, commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { hrefOf, visit as going } from "./Address.ts";
import { Comparison } from "./Comparison.ts";
import { Tabs } from "./Frame.ts";
import { GetDomainLook, GetInformation } from "./Queries.ts";
import { rightsOf } from "./Rights.ts";

class SetNameservers extends UiHttpApi.CommandService<SetNameservers>()("customer/SetNameservers", {
  ...commands,
  group: "domains",
  endpoint: "setNameservers",
}) {}

/** Fields that nobody has filled in name no server. */
const Filled = Schema.Array(Schema.String).pipe(
  Schema.decodeTo(Delegation, {
    decode: SchemaGetter.transform((names: ReadonlyArray<string>) => Array.filter(names, String.isNonEmpty)),
    encode: SchemaGetter.passthrough(),
  }),
);
const delegationOf = Schema.decodeUnknownOption(Filled);
const ServersInput = Schema.Struct({
  /** Nothing stands for those of the registrar. */
  nameservers: Schema.NullOr(Filled),
});
type Entered = typeof ServersInput.Encoded;

const ServersForm = Form.about("ServersForm", DomainId, {
  input: ServersInput,
  command: SetNameservers,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

/** Whose name servers they are. */
type Provider = "host" | "other" | "registrar";

/** There is always a field for one more, up to as many as a domain can have. */
const fieldsFor = (names: ReadonlyArray<string>) => Number.clamp(names.length + 1, { minimum: 3, maximum: 13 });

export const Servers = Html.component({
  name: "Servers",
  props: Schema.Struct({ domain: OwnDomainView }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    information: {
      query: GetInformation,
      // Where there is no registrar, nobody could tell.
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("lock") ? { params: { id: domain.id } } : undefined,
    },
    look: {
      query: GetDomainLook,
      args: ({ props: { domain }, reads: { visit } }) =>
        visit.site.looksAtDomains ? { params: { id: domain.id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(going($.props.domain.name, "dns").pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { pageOf, servers: own } = texts.domains;
      const { domain } = h.props;
      const { hostNameservers, id, name, nameservers } = domain;
      const rights = rightsOf(visit, domain);
      const host = format.host(name);

      const told = Option.map(AsyncResult.value(h.queries.information), (all) => all.nameservers);
      const seen = Option.map(AsyncResult.value(h.queries.look), (look) => look?.nameservers ?? []);
      const known = Option.getOrElse(
        Array.findFirst([...Option.toArray(told), nameservers, ...Option.toArray(seen)], Array.isReadonlyArrayNonEmpty),
        () => [],
      );
      const written = Array.map(known, format.host);
      const usual = Array.map(hostNameservers, format.host);
      const initial: Entered = { nameservers: written };
      const providerOf = ({ nameservers: names }: Entered): Provider =>
        names === null
          ? "registrar"
          : Array.isReadonlyArrayNonEmpty(usual) && Equal.equals(Array.filter(names, String.isNonEmpty), usual)
            ? "host"
            : "other";

      const form = ServersForm(h, {
        props: { subject: id, initial, success: own.saved },
        onEmit: { Sent: () => Message.Saved() },
        view: (parts) => {
          const fields = Fields.of(h, words, parts);
          const cell = fields.cell("nameservers");
          const names = cell.value ?? [];
          const provider = providerOf(parts.whole.value);
          const wanted = delegationOf(names);
          return fields.beside(
            h.div.class("form").children(
              fields.radios(
                {
                  path: "provider",
                  value: provider,
                  set: (next: Provider) =>
                    cell.set(next === "registrar" ? null : next === "host" ? usual : provider === "other" ? names : []),
                },
                {
                  label: own.provider,
                  options: [
                    ...(Array.isReadonlyArrayNonEmpty(usual)
                      ? [{ value: "host" as const, label: visit.site.companyName, about: format.list(usual) }]
                      : []),
                    ...(rights.can("records") ? [{ value: "registrar" as const, label: own.registrar }] : []),
                    { value: "other" as const, label: own.other },
                  ],
                },
              ),
              provider === "other" &&
                fields.composed(
                  { path: cell.path, value: names, set: cell.set },
                  { label: own.title },
                  ...Array.makeBy(fieldsFor(names), (index) =>
                    fields.text(
                      {
                        path: `nameservers.${index}`,
                        value: names[index] ?? "",
                        set: (next) =>
                          cell.set(
                            Array.makeBy(Math.max(names.length, index + 1), (at) =>
                              at === index ? next : (names[at] ?? ""),
                            ),
                          ),
                      },
                      { label: own.nth(format.number(index + 1)), isDemanded: index < 2 },
                    ),
                  ),
                ),
              fields.finish(words.messages.common.save, hrefOf(name, "dns")),
            ),
            h.aside
              .class("stack stack-l")
              .children(
                rights.can("records") &&
                  Option.isSome(wanted) &&
                  Comparison(h, { props: { id, nameservers: wanted.value } }),
              ),
          );
        },
      });

      return Page(h, {
        props: { title: own.title, headTitle: pageOf(own.title, host), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                rights.can("records") &&
                  LinkButton(h, {
                    label: texts.domains.dns.export,
                    icon: "download",
                    href: addressIn(visit.site, addresses.domains.zoneFile({ params: { id } })),
                  }).attrs({ rel: "external", download: "" }),
              ],
            }),
            Tabs(h, words, texts, rights, domain, "dns"),
            form,
          ),
      });
    },
  })
  .pipe(Component.provide([GetInformation.layer, GetDomainLook.layer, SetNameservers.layer]));
