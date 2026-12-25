/**
 * What a template says beside other words, such as those that wsctl has by now or those that it had before. Whoever
 * compares them takes over what they like, passage by passage.
 */
import { Array, Number, Option, Schema, String } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Figures } from "#components/Record";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import { TemplateId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";
import { Draft } from "#domain/Message";
import { merged, passagesOf } from "#domain/Passages";
import { OwnTemplateEdit, TemplateName, Variable } from "#domain/Templates";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { EditTemplate, SaveDraft } from "./TemplateParts.ts";

/** The template, and the page to which one goes back. */
export const Compared = Schema.TaggedUnion({
  Message: { message: TemplateName },
  Own: { id: TemplateId, ...OwnTemplateEdit.fields },
});

const Taken = Schema.Struct({ message: TemplateName, language: Language, draft: Draft });
const TakeButton = Action.make("TakeButton", Taken, {
  command: SaveDraft,
  args: ({ draft, ...params }) => ({ params, payload: draft }),
  backTo: ({ language, message }) => StaffRoute.MailTemplate.href({ params: { message }, search: { language } }),
});

const TakenOwn = Schema.Struct({ id: TemplateId, language: Language, input: OwnTemplateEdit });
const TakeOwnButton = Action.make("TakeOwnButton", TakenOwn, {
  command: EditTemplate,
  args: ({ id, input }) => ({ params: { id }, payload: input }),
  backTo: ({ id, language }) => StaffRoute.OwnTemplate.href({ params: { id }, search: { language } }),
});

/** Pages that compare provide this. */
export const comparingLayers = [SaveDraft.layer, EditTemplate.layer] as const;

const Message = UiSchema.TaggedEnum({ Chosen: { places: Schema.Array(Schema.Int) } });

const isVariable = Schema.is(Variable);
const tag = /(?<tag>\{\{\w+\}\})/u;

const edges = /^\n+|\n+$/gu;

/** A text in which what is filled in later stands by its name, without the empty lines around it. */
const Tagged = <M>(h: Html.H<M>, short: Readonly<Record<Variable, string>>, text: string) =>
  h.span.class("compared").children(
    ...Array.map(String.split(tag)(String.replace(edges, "")(text)), (part, index) => {
      const name = String.slice(2, -2)(part);
      return isVariable(name) && tag.test(part)
        ? h.span.key(`${index}`).class("tag").attr("title", part).children(short[name])
        : part;
    }),
  );

const read = Schema.decodeOption(Draft);

/** A passage beside what stands in its place. */
interface Row {
  /** The subject has the first, and the passages of the text follow. */
  readonly place: number;
  readonly name: string;
  readonly isSame: boolean;
  readonly ours: string;
  readonly theirs: string;
}

export const Comparing = Html.component({
  name: "Comparing",
  props: Schema.Struct({
    template: Compared,
    language: Language,
    ours: Schema.toEncoded(Draft),
    theirs: Schema.toEncoded(Draft),
    /** Where each of them is from. */
    from: Schema.Struct({ ours: Schema.String, theirs: Schema.String }),
  }),
  model: Schema.Struct({ chosen: Schema.Array(Schema.Int) }),
  message: Message,
  reads: { words: Words, texts: Texts },
}).make({
  init: () => ({ chosen: [] }),
  update: { Chosen: (_, { places }) => ({ chosen: places }) },
  view: (h, { chosen }) => {
    const { texts, words } = h.reads;
    const { mails: own } = texts.setup;
    const { common } = words.messages;
    const { from, language, ours, template, theirs } = h.props;
    const passages = passagesOf(ours.body, theirs.body);
    const subject: Row = {
      place: 0,
      name: own.subject,
      isSame: ours.subject === theirs.subject,
      ours: ours.subject,
      theirs: theirs.subject,
    };
    const body = Array.map(passages, (passage, index): Row => ({
      place: index + 1,
      name: own.text,
      isSame: passage.isSame,
      ours: Array.join(passage.ours, "\n"),
      theirs: Array.join(passage.theirs, "\n"),
    }));
    // Empty lines that are in both say nothing.
    const rows = Array.prepend(
      Array.filter(body, (row) => !row.isSame || String.isNonEmpty(String.trim(row.ours))),
      subject,
    );
    const differing = Array.filter(rows, ({ isSame }) => !isSame);
    const taken = read({
      subject: Array.contains(chosen, 0) ? theirs.subject : ours.subject,
      body: merged(passages, Array.map(chosen, Number.decrement)),
    });
    // Whoever takes nothing over has looked at it all the same, and is told only of what is new after that.
    const label = Array.isReadonlyArrayEmpty(chosen) ? own.keep : common.save;
    const { number } = words.format;
    return h.div.class("stack").children(
      Figures(h, [
        [common.language, endonyms[language]],
        [own.current, from.ours],
        [own.other, from.theirs],
        [own.differences, number(differing.length)],
        [own.taken, number(chosen.length)],
      ]),
      Rows(h, words, {
        rows,
        key: ({ place }) => `${place}`,
        choosing: {
          chosen: Array.filter(rows, ({ place }) => Array.contains(chosen, place)),
          onChosen: (those) => Message.Chosen({ places: Array.map(those, ({ place }) => place) }),
          isOff: ({ isSame }) => isSame,
          name: ({ name, ours: text, theirs: other }) => `${name}: ${other === "" ? text : other}`,
        },
        columns: [
          { name: own.part, cell: ({ name }) => name },
          { name: own.current, cell: (row) => (row.ours === "" ? "–" : Tagged(h, own.short, row.ours)) },
          { name: own.other, cell: (row) => (row.theirs === "" ? "–" : Tagged(h, own.short, row.theirs)) },
          {
            name: own.change,
            isShort: true,
            cell: (row) =>
              row.isSame
                ? h.span.class("faint").children(own.same)
                : row.ours === ""
                  ? own.added
                  : row.theirs === ""
                    ? own.dropped
                    : own.differs,
          },
        ],
      }),
      h.div.class("row").children(
        Option.match(taken, {
          onNone: () => h.p.class("notice notice-bad").children(own.previewWaits),
          onSome: (draft) =>
            Compared.match(template, {
              Message: ({ message }) =>
                TakeButton(h, { props: { subject: { message, language, draft }, label, look: "main" } }),
              Own: ({ drafts, id, name }) =>
                TakeOwnButton(h, {
                  props: {
                    subject: { id, language, input: { name, drafts: { ...drafts, [language]: draft } } },
                    label,
                    look: "main",
                  },
                }),
            }),
        }),
        LinkButton(h, {
          label: common.cancel,
          look: "side",
          href: Compared.match(template, {
            Message: ({ message }) => StaffRoute.MailTemplate.href({ params: { message }, search: { language } }),
            Own: ({ id }) => StaffRoute.OwnTemplate.href({ params: { id }, search: { language } }),
          }),
        }),
      ),
    );
  },
});
