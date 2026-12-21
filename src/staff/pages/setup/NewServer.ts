import { Array, Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { ServerId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AddForm, AddServer, blank, ServerInputs } from "./ServerForm.ts";

const { Server: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { id: ServerId } });

export const NewServer = Html.component({
  name: "NewServer",
  props: Schema.Struct({ route: StaffRoute.subset(["NewServer"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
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
            Head(h, { title: page.title(h.h1), about: texts.setup.servers.about }),
            AddForm(h, {
              props: { subject: null, initial: blank },
              onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
              // The first currency is the default one, in which the operator thinks.
              view: (form) => ServerInputs(h, words, texts, form, true, Array.head(visit.site.currencies)),
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(AddServer.layer));
