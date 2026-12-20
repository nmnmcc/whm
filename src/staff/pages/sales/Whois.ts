/** What the registry says of any name: whether somebody has it, since when and until when. */
import { Option, pipe, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Whois as Record } from "#components/Whois";
import { Words } from "#components/Words";
import { HostName } from "#domain/Text";

import { outside } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class LookUpDomain extends UiHttpApi.QueryService<LookUpDomain>()("staff/LookUpDomain", {
  ...outside,
  group: "staffDomains",
  endpoint: "whois",
}) {}

const nameIn = ({ name }: { readonly name?: string }) =>
  pipe(Option.fromNullishOr(name), Option.flatMap(Schema.decodeUnknownOption(HostName)));

export const Whois = Html.component({
  name: "Whois",
  props: Schema.Struct({ route: StaffRoute.subset(["Whois"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    record: {
      query: LookUpDomain,
      args: ({ props }) =>
        Option.getOrUndefined(Option.map(nameIn(props.route.search), (name) => ({ params: { name } }))),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { search } = h.props.route;
      const name = nameIn(search);
      return Page(h, {
        props: { title: texts.titles.Whois },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Filter(
              h,
              words,
              StaffRoute.Whois.href(),
              FilterText(h, { label: texts.sales.whois.name, name: "name", value: search.name }),
            ),
            Option.isSome(name) &&
              h.section
                .class("stack")
                .attr("aria-live", "polite")
                .children(
                  h.h2(words.messages.registry.whois.title(words.format.host(name.value))),
                  Loaded(h, words, h.queries.record, (record) => Record(h, words, record)),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide(LookUpDomain.layer));
