/** Who a domain is registered for, and who looks after it. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Contacts as OwnContacts } from "#components/domain/Contacts";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { OwnDomainView } from "#domain/OwnDomains";

import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Tabs } from "./Frame.ts";
import { ListDomains } from "./Queries.ts";
import { rightsOf } from "./Rights.ts";

export const Registrants = Html.component({
  name: "Registrants",
  props: Schema.Struct({ domain: OwnDomainView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    all: {
      query: ListDomains,
      // Whoever may change several at once can give the others the same contacts.
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).may("domains.change") ? { query: {} } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { domain } = h.props;
      const { id, name } = domain;
      const title = texts.domains.parts.contacts;
      const beside = Array.filter(
        Option.match(AsyncResult.value(h.queries.all), { onNone: () => [], onSome: Struct.get("entries") }),
        (other) => other.id !== id && Array.contains(other.together, "contacts"),
      );
      return Page(h, {
        props: { title, headTitle: texts.domains.pageOf(title, words.format.host(name)), isPrivate: true },
        view: (page) =>
          h.article
            .class("stack stack-l")
            .children(
              Head(h, { title: page.title(h.h1) }),
              Tabs(h, words, texts, rightsOf(visit, domain), domain, "contacts"),
              OwnContacts(h, { props: { id, beside: Array.map(beside, Struct.pick(["id", "name"])) } }),
            ),
      });
    },
  })
  .pipe(Component.provide(ListDomains.layer));
