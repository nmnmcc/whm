/** Reads the file of a bank in. What is in it is told before anything of it is kept. */
import { Array, Number, Option, pipe, Result, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { FieldSet, noteOf } from "#components/Control";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import { Files } from "#components/Files";
import * as Form from "#components/Form";
import { Icon } from "#components/Icon";
import { Facts } from "#components/Show";
import { failed, Finish, idle, Outcome, pending, Submission } from "#components/Submission";
import { told } from "#components/Toasts";
import { Words } from "#components/Words";
import { statementMegabytes, StatementContent, StatementOutcome, StatementReading } from "#domain/BankEntries";
import { besideFiles } from "#domain/Files";
import { gatewayChoices } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { usualWay } from "./MoneyFields.ts";

const group = "bank";

const packed = (files: ReadonlyArray<File>): FormData => {
  const form = new FormData();
  Array.forEach(files, (file) => {
    form.append("file", file);
  });
  return form;
};
const encodeReading = Schema.encodeResult(besideFiles(StatementReading));

class LookAtStatement extends UiHttpApi.CommandService<LookAtStatement>()("staff/LookAtBankStatement", {
  ...commands,
  group,
  endpoint: "look",
  args: { files: Files },
  request: ({ files }) => ({ payload: packed(files) }),
  invalidates: () => [],
}) {}
class EnterStatement extends UiHttpApi.CommandService<EnterStatement>()("staff/EnterBankStatement", {
  ...commands,
  group,
  endpoint: "enter",
  args: { files: Files, reading: StatementReading },
  request: ({ files, reading }) => {
    const form = packed(files);
    form.append("input", Result.getOrThrow(encodeReading(reading)));
    return { payload: form };
  },
}) {}

const ReadingForm = Form.about("StatementReadingForm", Files, {
  input: StatementReading,
  command: EnterStatement,
  args: (reading, files) => ({ files, reading }),
  isFleeting: true,
});

const Message = UiSchema.TaggedEnum({
  Added: { files: Files },
  Looked: { content: StatementContent },
  Failed: { failure: Failure },
  Entered: { outcome: StatementOutcome },
});

const dropping: Html.DropTargetOptions = { accepts: ["Files"], dropEffect: "copy", preventDefault: "always" };

const { BankEntries: address } = Router.navigable(StaffRoute);

const countOf = (content: StatementContent, of: "fresh" | "known" | "outgoing" | "unreadable") =>
  Number.sumAll(Array.map(content.accounts, Struct.get(of)));

export const StatementUpload = Html.component({
  name: "StatementUpload",
  props: Schema.Struct({ back: Schema.String }),
  model: Schema.Struct({
    /** The file that is looked at, if there is one yet. */
    files: Files,
    content: Schema.NullOr(StatementContent),
    submission: Submission,
  }),
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => ({ files: [], content: null, submission: idle }),
    update: {
      Added: ($, { files }) =>
        // The next one is not looked at before the last one was.
        $.model.submission._tag === "Pending" || Array.isReadonlyArrayEmpty(files)
          ? $.model
          : $.set({ files: Array.take(files, 1), content: null, submission: pending }).run(
              LookAtStatement.make({ files: Array.take(files, 1) }).pipe(
                Command.match({
                  onSuccess: (content) => Message.Looked({ content }),
                  onFailure: (failure) => Message.Failed({ failure }),
                }),
              ),
            ),
      Looked: ({ model }, { content }) => ({ ...model, content, submission: idle }),
      Failed: ({ model }, { failure }) => ({ ...model, submission: failed(failure) }),
      Entered: ($, { outcome: { entered, matched } }) => {
        const { texts, words } = $.reads;
        const { count } = words.format;
        return $.set({ files: [], content: null, submission: idle })
          .run(address.push().pipe(Command.asNoop))
          .send(ToastProvider, told(texts.billing.bank.entered(count(entered), count(matched))));
      },
    },
    view: (h, { content, files, submission }) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { balances, bank: own } = texts.billing;
      const [file] = files;
      const isBusy = submission._tag === "Pending";

      const chosen = FieldSet(
        h,
        words,
        {
          id: h.id("file"),
          label: own.file,
          hint: own.formats(format.fileSize(statementMegabytes * 2 ** 20)),
          isRequired: true,
        },
        h.div
          .class("stack")
          .on("drop", ({ files: dropped }) => Message.Added({ files: dropped }), dropping)
          .children(
            file !== undefined &&
              h.ul
                .class("files")
                .children(
                  h.li.children(
                    Icon(h, "clip"),
                    h.span.class("files-name").children(file.name),
                    h.span.class("faint").children(format.fileSize(file.size)),
                  ),
                ),
            h.label.class("button").children(
              Icon(h, "clip"),
              h.span(common.files.choose),
              h.input
                .class("unseen")
                .attrs({
                  type: "file",
                  accept: ".xml,.sta,.940,.mt940,.txt",
                  "aria-describedby": noteOf(h.id("file")),
                  "aria-busy": isBusy ? "true" : undefined,
                })
                .value("")
                .on("change", ({ files: added }) => Message.Added({ files: added })),
            ),
          ),
      );

      const contents = ({ accounts, format: written }: StatementContent) =>
        Array.map(accounts, ({ currency, from, fresh, known, name, outgoing, unreadable, until }) =>
          h.div.key(`${name} ${currency}`).children(
            Facts(h, [
              [own.format, written],
              [own.account, name],
              [balances.currency, currency],
              [common.spans.label, from === null || until === null ? null : format.span({ from, until })],
              [own.fresh, format.number(fresh)],
              [own.known, format.number(known)],
              [own.outgoing, outgoing === 0 ? null : format.number(outgoing)],
              [own.unreadable, format.number(unreadable)],
            ]),
          ),
        );

      const reading = (found: StatementContent) => {
        const former = Option.getOrNull(
          pipe(
            found.accounts,
            Array.map(Struct.get("former")),
            Array.findFirst((one) => one !== null),
          ),
        );
        return ReadingForm(h, {
          props: {
            subject: files,
            initial: former ?? { gateway: usualWay(words.naming), isAutomatic: true },
            success: null,
          },
          onEmit: { Sent: ({ result }) => Message.Entered({ outcome: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const automatic = fields.cell("isAutomatic");
            return fields.form(
              h.div.class("columns").children(
                fields.select(fields.cell("gateway"), {
                  label: own.enterAs,
                  options: gatewayChoices(words.naming),
                }),
                fields.select(
                  {
                    path: automatic.path,
                    value: automatic.value ? "automatic" : "byHand",
                    set: (way) => automatic.set(way === "automatic"),
                  },
                  {
                    label: own.matching,
                    hint: automatic.value ? own.automaticHint : undefined,
                    options: [
                      { value: "automatic", label: own.automatic },
                      { value: "byHand", label: own.byHand },
                    ],
                  },
                ),
              ),
              fields.finish(own.importing(format.count(countOf(found, "fresh"))), h.props.back),
            );
          },
        });
      };

      return h.div
        .class("stack stack-l")
        .children(
          chosen,
          Outcome(h, words, submission),
          ...(file === undefined || content === null ? [] : contents(content)),
          file !== undefined && content !== null && countOf(content, "fresh") > 0
            ? reading(content)
            : Finish(h, words, h.props.back, null),
        );
    },
  })
  .pipe(Component.provide([LookAtStatement.layer, EnterStatement.layer]));
