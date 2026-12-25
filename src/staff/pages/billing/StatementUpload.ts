/** Reads the file of a bank in. What is in it is told before anything of it is kept. */
import { Array, Effect, Equal, Match, Number, Option, pipe, Predicate, Result, Schema, Stream, Struct } from "effect";
import { Command, Component, Router, Subscription, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { FieldSet, noteOf } from "#components/Control";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import { Files } from "#components/Files";
import * as Form from "#components/Form";
import { Icon } from "#components/Icon";
import { currencies } from "#components/Profile";
import { Facts } from "#components/Show";
import { failed, Finish, idle, Outcome, pending, Submission } from "#components/Submission";
import { Table } from "#components/Table";
import { told } from "#components/Toasts";
import { Unfold } from "#components/Unfold";
import { type Wording, Words } from "#components/Words";
import {
  StatementColumn,
  StatementContent,
  StatementInput,
  StatementLayout,
  statementMegabytes,
  StatementOutcome,
  type StatementTable,
  tellsPayments,
} from "#domain/BankEntries";
import { besideFiles } from "#domain/Files";
import type { Problem } from "#domain/Problem";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { gatewayChoices } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { dayChoices, decimalChoices } from "../../Writing.ts";
import { usualWay } from "./MoneyFields.ts";

const group = "bank";

const packed = (files: ReadonlyArray<File>): FormData => {
  const form = new FormData();
  Array.forEach(files, (file) => {
    form.append("file", file);
  });
  return form;
};
const encodeInput = Schema.encodeResult(besideFiles(StatementInput));
const encodeLayout = Schema.encodeResult(besideFiles(StatementLayout));
const readLayout = Schema.decodeUnknownOption(StatementLayout);

class LookAtStatement extends UiHttpApi.CommandService<LookAtStatement>()("staff/LookAtBankStatement", {
  ...commands,
  group,
  endpoint: "look",
  args: {
    files: Files,
    /** How it is read if it is a table. Without that, it is guessed. */
    layout: Schema.NullOr(Schema.toType(StatementLayout)),
  },
  request: ({ files, layout }) => {
    const form = packed(files);
    if (layout !== null) form.append("layout", Result.getOrThrow(encodeLayout(layout)));
    return { payload: form };
  },
  invalidates: () => [],
}) {}
class EnterStatement extends UiHttpApi.CommandService<EnterStatement>()("staff/EnterBankStatement", {
  ...commands,
  group,
  endpoint: "enter",
  args: { files: Files, input: Schema.toType(StatementInput) },
  request: ({ files, input }) => {
    const form = packed(files);
    form.append("input", Result.getOrThrow(encodeInput(input)));
    return { payload: form };
  },
}) {}

const ReadingForm = Form.about("StatementReadingForm", Files, {
  input: StatementInput,
  command: EnterStatement,
  args: (input, files) => ({ files, input }),
  isFleeting: true,
});

const Settled = { layout: Schema.toType(StatementLayout) };
const LayoutEvent = UiSchema.TaggedEnum({ Settled });

/** Waits until nobody has changed for a moment how a table is read. */
const LayoutWatch = Html.component({
  name: "LayoutWatch",
  props: Schema.Struct(Settled),
  model: Schema.Null,
  message: LayoutEvent,
  events: LayoutEvent,
}).make({
  init: () => null,
  update: { Settled: ($, { layout }) => $.emit(LayoutEvent.Settled({ layout })) },
  subscriptions: ({ props: { layout } }) => {
    const { account, columns, currency, days, decimal } = layout;
    return [
      Subscription.make("settling", [account, currency, days, decimal, ...columns], () =>
        Stream.fromEffect(Effect.as(Effect.sleep("400 millis"), LayoutEvent.Settled({ layout }))),
      ),
    ];
  },
  view: (h) => h.span.class("unseen"),
});

const Message = UiSchema.TaggedEnum({
  Added: { files: Files },
  Looked: { content: Schema.toType(StatementContent) },
  /** Somebody has said how the table is read. */
  Explained: Settled,
  Failed: { failure: Failure },
  Entered: { outcome: StatementOutcome },
});

const dropping: Html.DropTargetOptions = { accepts: ["Files"], dropEffect: "copy", preventDefault: "always" };

const { BankEntries: address } = Router.navigable(StaffRoute);

const countOf = (content: StatementContent, of: "fresh" | "known" | "outgoing" | "unreadable") =>
  Number.sumAll(Array.map(content.accounts, Struct.get(of)));

/** What was done with the last file about one of the accounts. */
const formerIn = ({ accounts }: StatementContent) =>
  Array.head(Array.filter(Array.map(accounts, Struct.get("former")), Predicate.isNotNull));

type Layout = NonNullable<typeof StatementInput.Encoded.layout>;

/** What each column of a table means, with what stands in it first. */
const Columns = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  { billing: { bank: own }, imports }: StaffTexts,
  { columns }: StatementTable,
  fields: Fields.Fields<M, Whole>,
  cell: Form.Cell<Layout["columns"], Whole>,
) => {
  const rows = Array.zipWith(columns, Form.entriesOf(cell), (column, entry) => ({ ...column, entry }));
  return Table(h, words, {
    rows,
    empty: { add: null },
    key: ({ entry }) => entry.path,
    isNarrow: true,
    columns: [
      {
        name: imports.there,
        cell: ({ example, name }) =>
          name === "" ? example : h.div(name, example !== "" && h.div.class("faint small").children(example)),
      },
      {
        name: imports.here,
        cell: ({ entry, example, name }) =>
          h.div.class("cell-field").children(
            fields.optionalSelect(entry, {
              label: name === "" ? example : name,
              none: imports.unread,
              // Only the text can be in several.
              options: pipe(
                StatementColumn.literals,
                Array.filter(
                  (meaning) => meaning === "text" || meaning === entry.value || !Array.contains(cell.value, meaning),
                ),
                Array.map((value) => ({ value, label: own.columns[value] })),
              ),
            }),
          ),
      },
    ],
  });
};

const nothing = { files: [], content: null, first: null, asked: null, submission: idle };

export const StatementUpload = Html.component({
  name: "StatementUpload",
  props: Schema.Struct({ back: Schema.String }),
  model: Schema.Struct({
    /** The file that is looked at, if there is one yet. */
    files: Files,
    content: Schema.NullOr(Schema.toType(StatementContent)),
    /** What was found at first. The form begins with that, and looking at the file again does not change it. */
    first: Schema.NullOr(Schema.toType(StatementContent)),
    /** How the table was read when it was looked at last. */
    asked: Schema.NullOr(Schema.toType(StatementLayout)),
    submission: Submission,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => nothing,
    update: ($, message) => {
      const look = (files: typeof Files.Type, layout: StatementLayout | null) =>
        LookAtStatement.make({ files, layout }).pipe(
          Command.match({
            onSuccess: (content) => Message.Looked({ content }),
            onFailure: (failure) => Message.Failed({ failure }),
          }),
        );
      return Message.match(message, {
        Added: ({ files }) =>
          // The next one is not looked at before the last one was.
          $.model.submission._tag === "Pending" || Array.isReadonlyArrayEmpty(files)
            ? $.model
            : $.set({ ...nothing, files: Array.take(files, 1), submission: pending }).run(
                look(Array.take(files, 1), null),
              ),
        Explained: ({ layout }) =>
          $.evolve({ asked: () => layout, submission: () => pending }).run(look($.model.files, layout)),
        Looked: ({ content }) =>
          $.evolve({
            content: () => content,
            first: (first) => first ?? content,
            asked: (asked) => asked ?? Option.getOrNull(readLayout(content.table?.layout)),
            submission: () => idle,
          }),
        Failed: ({ failure }) => $.evolve({ submission: () => failed(failure) }),
        Entered: ({ outcome: { entered, matched } }) => {
          const { texts, words } = $.reads;
          const { count } = words.format;
          return $.set(nothing)
            .run(address.push().pipe(Command.asNoop))
            .send(ToastProvider, told(texts.billing.bank.entered(count(entered), count(matched))));
        },
      });
    },
    view: (h, { asked, content, files, first, submission }) => {
      const { texts, visit, words } = h.reads;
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
                  accept: ".xml,.sta,.940,.mt940,.txt,.csv",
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

      const reading = (found: StatementContent, begun: StatementContent) => {
        const former = formerIn(begun);
        return ReadingForm(h, {
          props: {
            subject: files,
            initial: {
              ...Option.getOrElse(former, () => ({ gateway: usualWay(words.naming), isAutomatic: true })),
              layout: begun.table?.layout ?? null,
            },
            success: null,
          },
          onEmit: { Sent: ({ result }) => Message.Entered({ outcome: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const automatic = fields.cell("isAutomatic");
            const { path, set, value: draft } = fields.cell("layout");
            const layout = readLayout(draft);
            const said = (problem: Problem) => Match.valueTags(problem, common.problem(format));
            const isAsked = Option.exists(layout, (one) => Equal.equals(one, asked));
            const explained = (table: StatementTable, cell: Form.Cell<Layout, typeof form.whole.value>) => {
              const { columns } = cell.value;
              const lists = Columns(h, words, texts, table, fields, Form.at(cell, "columns"));
              const writing = h.div.class("columns").children(
                !Array.contains(columns, "account") && fields.text(Form.at(cell, "account"), { label: own.account }),
                !Array.contains(columns, "currency") &&
                  fields.optionalSelect(Form.at(cell, "currency"), {
                    label: balances.currency,
                    options: currencies(words, visit.site.currencies),
                  }),
                fields.select(Form.at(cell, "days"), { label: texts.imports.days, options: dayChoices }),
                fields.select(Form.at(cell, "decimal"), { label: texts.imports.decimal, options: decimalChoices }),
              );
              return h.div.class("stack").children(
                // Whoever has read such a file before need not look at all of its columns again.
                table.isKnown
                  ? Unfold(h, texts.imports.columns, h.div.class("stack").children(lists, writing))
                  : h.div.class("stack").children(h.h3(texts.imports.columns), lists, writing),
                !tellsPayments(cell.value) &&
                  h.p.class("notice notice-bad").children(said({ _tag: "Misshapen", shape: "statement_columns" })),
                !isBusy &&
                  !isAsked &&
                  Option.isSome(layout) &&
                  LayoutWatch(h, {
                    props: { layout: layout.value },
                    onEmit: { Settled: (settled) => Message.Explained(settled) },
                  }),
              );
            };
            const isKnown = Predicate.isNullish(draft) || isAsked;
            return fields.form(
              found.table !== null &&
                Predicate.isNotNullish(draft) &&
                explained(found.table, { path, set, value: draft }),
              ...(isKnown ? contents(found) : []),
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
              isKnown && !isBusy && countOf(found, "fresh") > 0
                ? fields.finish(own.importing(format.count(countOf(found, "fresh"))), h.props.back)
                : Finish(h, words, h.props.back, null),
            );
          },
        });
      };

      return h.div
        .class("stack stack-l")
        .children(
          chosen,
          Outcome(h, words, submission),
          ...(content === null || first === null
            ? [Finish(h, words, h.props.back, null)]
            : content.table !== null || countOf(content, "fresh") > 0
              ? [reading(content, first)]
              : [...contents(content), Finish(h, words, h.props.back, null)]),
        );
    },
  })
  .pipe(Component.provide([LookAtStatement.layer, EnterStatement.layer]));
