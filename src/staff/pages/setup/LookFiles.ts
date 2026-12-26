/** The files that make the look, each of which waits in the draft as soon as it is chosen, so that the preview has it. */
import { Array, Equal, Record, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Failure } from "#components/Failure";
import { Files } from "#components/Files";
import { failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import { acceptedTypes, addressOf, LookFile, LookFileKind, type LookFileType } from "#domain/Look";
import { addressIn } from "#domain/Site";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { DraftSettings } from "./SectionForm.ts";

class SendLookFile extends UiHttpApi.CommandService<SendLookFile>()("staff/SendLookFile", {
  ...commands,
  group: "look",
  endpoint: "sendFile",
  args: { params: Schema.Struct({ kind: LookFileKind }), files: Files },
  request: ({ files, params }) => {
    const payload = new FormData();
    Array.forEach(files, (file) => {
      payload.append("file", file);
    });
    return { params, payload };
  },
}) {}

const endings: Readonly<Record<LookFileType, string>> = {
  svg: ".svg",
  png: ".png",
  jpeg: ".jpg,.jpeg",
  woff2: ".woff2",
};

const Named = Schema.NullOr(LookFile);
const Message = UiSchema.TaggedEnum({
  Chose: { files: Files },
  /** Which file there is to be, if any. */
  Wanted: { file: Named },
  Done: {},
  Failed: { failure: Failure },
});

const LookFileRow = Html.component({
  name: "LookFileRow",
  props: Schema.Struct({
    kind: LookFileKind,
    /** What visitors see, and what they would see if the draft held. */
    published: Named,
    wanted: Named,
  }),
  model: Schema.Struct({ submission: Submission }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: () => ({ submission: idle }),
  update: {
    Chose: ($, { files }) =>
      files.length === 0
        ? $.model
        : $.set({ submission: pending }).run(
            SendLookFile.make({ params: { kind: $.props.kind }, files }).pipe(
              Command.match({
                onSuccess: (file) => Message.Wanted({ file }),
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          ),
    Wanted: ($, { file }) =>
      $.set({ submission: pending }).run(
        DraftSettings.make({ payload: Record.singleton($.props.kind, file) }).pipe(
          Command.match({
            onSuccess: () => Message.Done(),
            onFailure: (failure) => Message.Failed({ failure }),
          }),
        ),
      ),
    Done: () => ({ submission: idle }),
    Failed: (_, { failure }) => ({ submission: failed(failure) }),
  },
  view: (h, { submission }) => {
    const { texts, visit, words } = h.reads;
    const { kind, published, wanted } = h.props;
    const { common } = words.messages;
    const { help, label } = texts.settings.setting[kind];
    const { choose, replace } = texts.setup.look;
    const about = `look-${kind}-about`;
    const isWaiting = !Equal.equals(published, wanted);
    const isBusy = submission._tag === "Pending";
    const choosing = wanted === null ? choose : replace;
    const leaving = isWaiting ? common.undo : common.remove;
    return h.li.children(
      h.div.class("lines-text").children(
        h.span(label),
        h.span
          .class("lines-about")
          .id(about)
          .children(
            wanted === null
              ? help
              : h.a.attrs({ href: addressIn(visit.site, addressOf(wanted)), target: "_blank" }).children(wanted.name),
          ),
        Outcome(h, words, submission),
      ),
      h.div.class("lines-end").children(
        h.label
          .class("button button-text")
          .attr("aria-busy", isBusy ? "true" : undefined)
          .children(
            choosing,
            h.input
              .class("unseen")
              .attrs({
                type: "file",
                accept: Array.join(
                  Array.map(acceptedTypes[kind], (type) => endings[type]),
                  ",",
                ),
                "aria-label": `${label} · ${choosing}`,
                "aria-describedby": about,
              })
              // It is emptied each time, so that the same file can be chosen again.
              .value("")
              .on("change", ({ files }) => Message.Chose({ files })),
          ),
        (isWaiting || wanted !== null) &&
          Button(h, {
            label: leaving,
            look: "text",
            isBusy,
            onPress: Message.Wanted({ file: isWaiting ? published : null }),
          }).attr("aria-label", `${label} · ${leaving}`),
      ),
    );
  },
});

/** The file of each kind, if there is one. */
const Each = Schema.Struct({ logo: Named, darkLogo: Named, paperLogo: Named, icon: Named, typeface: Named });

export const LookFiles = Html.component({
  name: "LookFiles",
  props: Schema.Struct({ published: Each, wanted: Each }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { published, wanted } = h.props;
      return h.section.children(
        h.h2(h.reads.texts.setup.settings.groups.files),
        h.ul
          .class("lines")
          .children(
            ...Array.map(LookFileKind.literals, (kind) =>
              LookFileRow(h, { key: kind, props: { kind, published: published[kind], wanted: wanted[kind] } }),
            ),
          ),
      );
    },
  })
  .pipe(Component.provide([SendLookFile.layer]));
