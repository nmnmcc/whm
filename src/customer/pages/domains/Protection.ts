/** What protects a domain, and what was done about that. */
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Signing } from "#components/domain/Signing";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { OwnDomainView } from "#domain/OwnDomains";

import { History } from "../../History.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Tabs } from "./Frame.ts";
import { rightsOf } from "./Rights.ts";
import { Settings } from "./Settings.ts";

export const Protection = Html.component({
  name: "DomainProtection",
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
    const { pageOf, parts } = texts.domains;
    const rights = rightsOf(visit, domain);
    const settings = Settings(h, { props: { domain, isWhole: false } });
    const history = History(h, { props: { about: domain.id } });
    return Page(h, {
      props: {
        title: parts.security,
        headTitle: pageOf(parts.security, words.format.host(domain.name)),
        isPrivate: true,
      },
      view: (page) =>
        h.article
          .class("stack stack-l")
          .children(
            Head(h, { title: page.title(h.h1) }),
            Tabs(h, words, texts, rights, domain, "security"),
            rights.can("sign")
              ? h.div
                  .class("columns columns-l")
                  .children(
                    h.div.class("stack stack-l").children(settings, history),
                    Signing(h, { props: { id: domain.id } }),
                  )
              : h.div.class("columns columns-l").children(settings, history),
          ),
    });
  },
});
