import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { ServerId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AddForm, AddServer, blank, ListPanels, ServerInputs } from "./ServerForm.ts";

const { Server: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { id: ServerId } });

export const NewServer = Html.component({
  name: "NewServer",
  props: Schema.Struct({ route: StaffRoute.subset(["NewServer"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { panels: { query: ListPanels, args: () => ({}) } },
})
  .make({
    init: () => null,
    // There one sees whether the connection works.
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      return Page(h, {
        props: { title: texts.titles.NewServer },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            Loaded(h, words, h.queries.panels, (panels) => {
              const first = Array.findFirst(panels, ({ enabled }) => enabled);
              return Option.isNone(first)
                ? h.p
                    .class("notice")
                    .children(
                      texts.setup.servers.noPanels,
                      " ",
                      h.a.attr("href", StaffRoute.Plugins.href()).children(texts.titles.Plugins),
                    )
                : AddForm(h, {
                    props: { subject: null, initial: blank(first.value.name) },
                    onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                    // The first currency is the default one, in which the operator thinks.
                    view: (form) =>
                      ServerInputs(h, words, texts, form, panels, true, Array.head(visit.site.currencies)),
                  });
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListPanels.layer, AddServer.layer]));
