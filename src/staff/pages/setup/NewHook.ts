import { Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { MadeHook } from "#domain/Hooks";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AddForm, AddHook, blank, DestinationInputs, FreshSecret, GetHookChoices, HookInputs } from "./HookForm.ts";

const { Hook: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { made: MadeHook } });

export const NewHook = Html.component({
  name: "NewHook",
  props: Schema.Struct({ route: StaffRoute.subset(["NewHook"]) }),
  /** The secret of a new hook keeps the whole model out of what the browser remembers. */
  model: Schema.Struct({ made: Schema.NullOr(MadeHook) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { choices: { query: GetHookChoices, args: () => ({}) } },
})
  .make({
    init: () => ({ made: null }),
    update: {
      // There it can be tested.
      Added: ($, { made }) =>
        made.secret === null ? $.run(address.push({ params: { id: made.id } }).pipe(Command.asNoop)) : { made },
    },
    view: (h, { made }) => {
      const { texts, visit, words } = h.reads;
      const { hooks: own, titles } = texts;
      return Page(h, {
        props: { title: titles.NewHook },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            made !== null && made.secret !== null
              ? FreshSecret(
                  h,
                  texts,
                  made.secret,
                  h.p(
                    h.a
                      .class("button button-primary")
                      .attr("href", StaffRoute.Hook.href({ params: { id: made.id } }))
                      .children(own.onward),
                  ),
                )
              : Loaded(h, words, h.queries.choices, (choices) =>
                  AddForm(h, {
                    props: { subject: null, initial: blank(words.house) },
                    onEmit: { Sent: ({ result }) => Message.Added({ made: result }) },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      const destination = fields.cell("destination");
                      const { set, value } = form.whole;
                      return fields.form(
                        ...DestinationInputs(fields, texts, destination),
                        ...HookInputs(
                          h,
                          words,
                          texts,
                          fields,
                          { ...form.whole, set: (hook) => set({ ...value, ...hook }) },
                          {
                            channel: destination.value._tag,
                            choices,
                            may: visit.may,
                          },
                        ),
                        fields.finish(words.messages.common.save, StaffRoute.Hooks.href()),
                      );
                    },
                  }),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetHookChoices.layer, AddHook.layer]));
