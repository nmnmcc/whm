/** Who a domain is registered for, and who looks after it. */
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Contacts as OwnContacts } from "#components/domain/Contacts";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { OwnDomainView } from "#domain/OwnDomains";

import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Tabs } from "./Frame.ts";
import { rightsOf } from "./Rights.ts";

export const Registrants = Html.component({
  name: "Registrants",
  props: Schema.Struct({ domain: OwnDomainView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, visit, words } = h.reads;
    const { domain } = h.props;
    const { id, name } = domain;
    const title = texts.domains.parts.contacts;
    return Page(h, {
      props: { title, headTitle: texts.domains.pageOf(title, words.format.host(name)), isPrivate: true },
      view: (page) =>
        h.article
          .class("stack stack-l")
          .children(
            Head(h, { title: page.title(h.h1) }),
            Tabs(h, words, texts, rightsOf(visit, domain), domain, "contacts"),
            OwnContacts(h, { props: { id } }),
          ),
    });
  },
});
