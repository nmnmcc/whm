/** The files that make the look, each of which counts as soon as it is chosen. */
import { Icon } from "@nmnmcc/material/Icon";
import { Ripple } from "@nmnmcc/material/Ripple";
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { Failure } from "#components/Failure";
import { Files } from "#components/Files";
import { Loaded } from "#components/Loaded";
import { busy, done, failed, idle, Outcome, pending, Submission, told } from "#components/Submission";
import { Words } from "#components/Words";
import { acceptedTypes, LookFileKind, type LookFileType, Shown } from "#domain/Look";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class ListLookFiles extends UiHttpApi.QueryService<ListLookFiles>()("staff/ListLookFiles", {
  ...queries,
  group: "look",
  endpoint: "files",
}) {}

const about = Schema.Struct({ kind: LookFileKind });

class SaveLookFile extends UiHttpApi.CommandService<SaveLookFile>()("staff/SaveLookFile", {
  ...commands,
  group: "look",
  endpoint: "saveFile",
  args: { params: about, files: Files },
  request: ({ files, params }) => {
    const payload = new FormData();
    Array.forEach(files, (file) => {
      payload.append("file", file);
    });
    return { params, payload };
  },
}) {}
class RemoveLookFile extends UiHttpApi.CommandService<RemoveLookFile>()("staff/RemoveLookFile", {
  ...commands,
  group: "look",
  endpoint: "removeFile",
}) {}

const RemoveButton = Action.make("RemoveLookFileButton", LookFileKind, {
  command: RemoveLookFile,
  args: (kind) => ({ params: { kind } }),
});

const endings: Readonly<Record<LookFileType, string>> = {
  svg: ".svg",
  png: ".png",
  jpeg: ".jpg,.jpeg",
  woff2: ".woff2",
};

const Message = UiSchema.TaggedEnum({ Chose: { files: Files }, Done: {}, Failed: { failure: Failure } });

/** One of the files: what is there now, and a button for another. */
const LookFileRow = Html.component({
  name: "LookFileRow",
  props: Schema.Struct({ kind: LookFileKind, file: Schema.NullOr(Shown) }),
  model: Schema.Struct({ submission: Submission }),
  message: Message,
  reads: { words: Words, texts: Texts },
}).make({
  init: () => ({ submission: idle }),
  update: {
    Chose: ($, { files }) =>
      files.length === 0
        ? $.model
        : $.set({ submission: pending }).run(
            SaveLookFile.make({ params: { kind: $.props.kind }, files }).pipe(
              Command.match({
                onSuccess: () => Message.Done(),
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          ),
    Done: ($) => $.set({ submission: done }).send(ToastProvider, told($.reads.words.messages.common.saved)),
    Failed: (_, { failure }) => ({ submission: failed(failure) }),
  },
  view: (h, { submission }) => {
    const { texts, words } = h.reads;
    const { common } = words.messages;
    const { file, kind } = h.props;
    const own = texts.settings.lookFile[kind];
    const hint = `look-${kind}-hint`;
    return h.li.class("look-file").children(
      h.div
        .class("look-file-picture", kind === "darkLogo" && "look-dark")
        .children(
          file === null
            ? Icon(h, kind === "typeface" ? "text_fields" : "image")
            : file.type === "woff2"
              ? Icon(h, "match_case", { filled: true })
              : h.img.attrs({ src: file.url, alt: own.label }),
        ),
      h.div
        .class("stack look-file-about")
        .children(h.h3(own.label), h.p.class("group-hint").id(hint).children(own.help), Outcome(h, words, submission)),
      h.div.class("row").children(
        h.label
          .class("attach md-interactive md-focus-ring-within")
          .attr("aria-busy", busy(submission))
          .children(
            Ripple(h),
            Icon(h, "upload"),
            h.span(file === null ? texts.setup.look.choose : texts.setup.look.replace),
            h.input
              .class("hidden")
              .attrs({
                type: "file",
                accept: Array.join(
                  Array.map(acceptedTypes[kind], (type) => endings[type]),
                  ",",
                ),
                "aria-label": own.label,
                "aria-describedby": hint,
              })
              // It is emptied each time, so that the same file can be chosen again.
              .value("")
              .on("change", ({ files }) => Message.Chose({ files })),
          ),
        file !== null && RemoveButton(h, { props: { subject: kind, label: common.remove, look: "plain" } }),
      ),
    );
  },
});

export const LookFiles = Html.component({
  name: "LookFiles",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { files: { query: ListLookFiles, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      return h.section.class("stack").children(
        h.h2(texts.setup.look.files),
        Loaded(h, words, h.queries.files, (files) =>
          h.ul.class("look-files").children(
            ...Array.map(LookFileKind.literals, (kind) =>
              LookFileRow(h, {
                key: kind,
                props: { kind, file: files[kind] },
              }),
            ),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([ListLookFiles.layer, SaveLookFile.layer, RemoveLookFile.layer]));
