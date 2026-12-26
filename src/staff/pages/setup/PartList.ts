/**
 * What the pages for customers are made of: each part with a switch, and those of the first page in an order. What is
 * changed here waits in the draft at once, as the preview beside it shows that.
 */
import { Array, Equal, Option, pipe, Schema, String } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { BareSwitch } from "#components/Control";
import { Failure } from "#components/Failure";
import { Sorting } from "#components/Sorting";
import { failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { FramePart, FrameParts, PagePart, StartPart, StartParts } from "#domain/Front";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { DraftSettings } from "./SectionForm.ts";

/** What is on the pages, and in which order. */
const Built = Schema.Struct({ frameParts: FrameParts, startParts: StartParts });

const Message = UiSchema.TaggedEnum({
  SwitchedAround: { part: FramePart, isShown: Schema.Boolean },
  SwitchedFirst: { part: StartPart, isShown: Schema.Boolean },
  Moved: { from: Schema.Int, to: Schema.Int },
  Done: {},
  Failed: { failure: Failure },
  Renewed: {},
});

export const PartList = Html.component({
  name: "PartList",
  props: Schema.Struct({
    /** The one whose fields the page shows. */
    chosen: PagePart,
    /** As the draft has it. */
    built: Built,
    /** What is in each part, in few words. */
    about: Schema.Record(PagePart, Schema.String),
  }),
  model: Schema.Struct({ submission: Submission, built: Built }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: ({ props: { built } }) => ({ submission: idle, built }),
  onPropsChange: ({ built }, before) => (Equal.equals(built, before.built) ? undefined : Message.Renewed()),
  update: ($, message) => {
    const { frameParts, startParts } = $.model.built;
    const send = (change: Partial<typeof Built.Type>) =>
      $.set({ submission: pending, built: { ...$.model.built, ...change } }).run(
        DraftSettings.make({ payload: change }).pipe(
          Command.match({
            onSuccess: () => Message.Done(),
            onFailure: (failure) => Message.Failed({ failure }),
          }),
        ),
      );
    return Message.match(message, {
      SwitchedAround: ({ isShown, part }) => send({ frameParts: { ...frameParts, [part]: isShown } }),
      SwitchedFirst: ({ isShown, part }) =>
        send({ startParts: Array.map(startParts, (each) => (each.part === part ? { part, isShown } : each)) }),
      Moved: ({ from, to }) =>
        pipe(
          Array.get(startParts, from),
          Option.flatMap((moved) => Array.insertAt(Array.remove(startParts, from), to, moved)),
          Option.match({ onNone: () => $.model, onSome: (next) => send({ startParts: next }) }),
        ),
      Done: () => $.evolve({ submission: () => idle }),
      // What the draft has holds again.
      Failed: ({ failure }) => ({ built: $.props.built, submission: failed(failure) }),
      Renewed: () => $.evolve({ built: () => $.props.built }),
    });
  },
  view: (h, { built, submission }) => {
    const { texts, visit, words } = h.reads;
    const { about, chosen } = h.props;
    const own = texts.setup.front;
    const mayChange = visit.may("settings.change");
    const row = (part: PagePart, isShown: boolean, onToggle: (isShown: boolean) => typeof Message.Type) =>
      h.div.class("page-part").children(
        h.div.class("lines-text").children(
          h.a
            .attrs({
              href: StaffRoute.SitePages.href({ search: { part } }),
              "aria-current": part === chosen ? "true" : undefined,
            })
            .children(own.parts[part]),
          String.isNonEmpty(about[part]) && h.span.class("lines-about").children(about[part]),
        ),
        BareSwitch(h, { label: own.parts[part], isChecked: isShown, isOff: !mayChange, onToggle }),
      );
    const first = (index: number) => {
      const place = built.startParts[index];
      return place === undefined
        ? null
        : row(place.part, place.isShown, (isShown) => Message.SwitchedFirst({ part: place.part, isShown }));
    };
    const { startParts } = built;
    return h.div.class("stack stack-l page-parts").children(
      Outcome(h, words, submission),
      h.section.children(
        h.h2(own.everywhere),
        h.ul.children(
          ...Array.map(FramePart.literals, (part) =>
            h.li
              .key(part)
              .children(row(part, built.frameParts[part], (isShown) => Message.SwitchedAround({ part, isShown }))),
          ),
        ),
      ),
      h.section.children(
        h.h2(own.start),
        mayChange
          ? Sorting(h, words, {
              rows: Array.map(startParts, ({ part }) => ({ id: part, name: own.parts[part] })),
              moved: (from, to) => Message.Moved({ from, to }),
              row: first,
            })
          : h.ul.children(...Array.map(startParts, ({ part }, index) => h.li.key(part).children(first(index)))),
      ),
    );
  },
});
