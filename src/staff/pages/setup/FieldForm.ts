/** What the pages of custom fields have in common: whose they are, what is asked of a field, and how it looks to those who fill it in. */
import { Array, Match, Option, pipe, Record, Redacted, Result, Schema } from "effect";
import { UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Field, saying, TextField } from "#components/Control";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import * as Order from "#components/Order";
import { Table } from "#components/Table";
import * as Toggle from "#components/Toggle";
import { type Wording, Words } from "#components/Words";
import { FieldInput, FieldOwner, type FieldView, keyOf, longest, type NewField, Shape } from "#domain/CustomFields";
import { FieldId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import * as Problem from "#domain/Problem";
import { NewSoundField, Questions, SoundField } from "#domain/Questions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries, removals } from "../../Client.ts";
import { TextTabs } from "./Drafts.ts";

export class ListFields extends UiHttpApi.QueryService<ListFields>()("staff/ListFields", {
  ...queries,
  group: "fields",
  endpoint: "fields",
}) {}
class AddField extends UiHttpApi.CommandService<AddField>()("staff/AddField", {
  ...commands,
  group: "fields",
  endpoint: "addField",
}) {}
class ArrangeFields extends UiHttpApi.CommandService<ArrangeFields>()("staff/ArrangeFields", {
  ...commands,
  group: "fields",
  endpoint: "arrangeFields",
}) {}
class EditField extends UiHttpApi.CommandService<EditField>()("staff/EditField", {
  ...commands,
  group: "fields",
  endpoint: "editField",
}) {}
class RemoveField extends UiHttpApi.CommandService<RemoveField>()("staff/RemoveField", {
  ...removals,
  group: "fields",
  endpoint: "removeField",
}) {}
export const fieldLayers = [
  ListFields.layer,
  AddField.layer,
  ArrangeFields.layer,
  EditField.layer,
  RemoveField.layer,
] as const;

export const AddFieldForm = Form.make("AddFieldForm", {
  input: NewSoundField,
  command: AddField,
  args: (payload) => ({ payload }),
});
export const EditFieldForm = Form.about("EditFieldForm", FieldId, {
  input: SoundField,
  command: EditField,
  args: (payload, field) => ({ params: { field }, payload }),
});
const RemoveFieldButton = Action.make(
  "RemoveFieldButton",
  Schema.Struct({ id: FieldId, owner: FieldOwner, back: Schema.String }),
  {
    command: RemoveField,
    args: ({ id }) => ({ params: { field: id } }),
    backTo: ({ back }) => back,
  },
);

/** The buttons that move a field among those of the same owner. */
export const FieldOrder = Order.make(
  "FieldOrder",
  { id: FieldId, about: Schema.Null },
  { command: ArrangeFields, args: (payload) => ({ payload }) },
);

/** Switches a field off, and on again, without a form. */
export const FieldSwitch = Toggle.make(
  "FieldSwitch",
  Schema.Struct({ id: FieldId, field: FieldInput }),
  ({ field, id }, enabled) => EditField.make({ params: { field: id }, payload: { ...field, enabled } }),
);

type Values = typeof FieldInput.Encoded;
type NewValues = typeof NewField.Encoded;
type ShapeValues = Values["shape"];
type Kind = ShapeValues["_tag"];

const kinds: ReadonlyArray<Kind> = ["Line", "Lines", "Link", "Password", "Choice", "Tick", "Country"];

/** What a field of another kind starts with. It keeps the pattern, if both can have one. */
const reshaped = (kind: Kind, from: ShapeValues): ShapeValues => {
  const pattern = "pattern" in from ? from.pattern : null;
  return Match.value(kind).pipe(
    Match.withReturnType<ShapeValues>(),
    Match.when("Line", () => ({ _tag: "Line", most: 100, pattern })),
    Match.when("Lines", () => ({ _tag: "Lines", pattern })),
    Match.when("Password", () => ({ _tag: "Password", pattern })),
    Match.when("Choice", () => ({ _tag: "Choice", choices: [{ value: "", text: {} }] })),
    Match.when("Link", () => ({ _tag: "Link" })),
    Match.when("Tick", () => ({ _tag: "Tick" })),
    Match.when("Country", () => ({ _tag: "Country" })),
    Match.exhaustive,
  );
};

/** What a new field begins with. */
export const blankFor = (owner: NewValues["owner"], isAddon = false): NewValues => ({
  owner,
  key: "",
  name: {},
  description: {},
  shape: { _tag: "Line", most: 100, pattern: null },
  // An add-on is not ordered on a page of its own, so nothing of it is asked there.
  staffOnly: isAddon,
  required: false,
  asked: true,
  onInvoice: false,
  origin: false,
  enabled: true,
});

/** What a form that changes a field begins with. */
export const filled = Form.filled(FieldInput);

/** Whom fields belong to, which decides what they can be. */
export type Whose = "addon" | "customers" | "department" | "product";

export const whoseOf = ({ _tag }: NewValues["owner"]): Whose =>
  _tag === "Customers" ? "customers" : _tag === "Department" ? "department" : "product";

type Own = StaffTexts["setup"]["customFields"];

const isRight = Schema.decodeUnknownResult(Questions);

const TestMessage = UiSchema.TaggedEnum({ Typed: { text: Schema.String } });

/** Tries the rules of a field that is being made. What is typed here is checked at once, as the answers to it will be. */
const TestValue = Html.component({
  name: "TestValue",
  props: Schema.Struct({ id: Schema.String, label: Schema.String, shape: Shape }),
  model: Schema.String,
  message: TestMessage,
  reads: { words: Words },
}).make({
  init: () => "",
  update: { Typed: (_, { text }) => text },
  view: (h, text) => {
    const { words } = h.reads;
    const { id, label, shape } = h.props;
    const asked = { key: "test", required: "never", shape };
    const question =
      shape._tag === "Password"
        ? { ...asked, _tag: "Secret", value: Redacted.make(text), isStored: false }
        : { ...asked, _tag: "Text", value: text };
    const problem = pipe(
      Result.getFailure(isRight([question])),
      Option.flatMap(({ issue }) => Array.head(Array.fromIterable(Problem.ofIssue(issue).values()))),
      Option.map(Match.valueTags(words.messages.common.problem(words.format))),
      Option.getOrUndefined,
    );
    return TextField(h, words, {
      id,
      label,
      problem,
      isRequired: false,
      name: "test",
      value: text,
      onUpdate: (typed) => TestMessage.Typed({ text: typed }),
    });
  },
});

/** Something that a field keeps once it is there, where the others have what can be changed. */
const Kept = <M>(
  h: Html.H<M>,
  words: Wording,
  { value, ...about }: Omit<Parameters<typeof Field>[2], "isRequired"> & { readonly value: string },
) =>
  Field(
    h,
    words,
    { ...about, isRequired: true },
    h.div
      .class("box")
      .children(h.input.attrs({ ...saying({ ...about, isRequired: true }), disabled: "" }).value(value)),
  );

/**
 * What a form says of a field, whatever else it says. What does not go with the rest is left out, as the form does not
 * show it then: staff are not made to fill in, a password is told nowhere, and only customers come from somewhere.
 */
const agreeing = <Whole>(cell: Form.Cell<Values, Whole>, whose: Whose): Form.Cell<Values, Whole> => ({
  ...cell,
  set: (values) => {
    const isSecret = values.shape._tag === "Password";
    return cell.set({
      ...values,
      required: values.required && !values.staffOnly,
      onInvoice: values.onInvoice && !isSecret && whose !== "department",
      origin: values.origin && !isSecret && whose === "customers",
    });
  },
});

/** What the pages know of what the fields of a form stand in. */
interface Around {
  readonly words: Wording;
  readonly own: Own;
  readonly whose: Whose;
}

/** What is asked: the kind of the field, what that kind needs, and what helps to fill it in. */
const askedInputs = <M, Whole extends object>(
  h: Html.H<M>,
  { own, words }: Around,
  form: Fields.Parts<Whole>,
  field: Form.Cell<Values, Whole>,
  /** How much is filled in already, which fixes the kind. */
  values: number,
) => {
  const fields = Fields.of(h, words, form);
  const shape = Form.at(field, "shape");
  const { number } = words.format;
  const { value } = shape;
  const pattern = "pattern" in value ? value.pattern : null;
  return [
    values > 0
      ? Kept(h, words, {
          id: form.id("shape"),
          label: own.kind,
          value: own.kinds[value._tag],
          hint: own.fixed(number(values)),
        })
      : fields.select(
          { path: `${shape.path}._tag`, value: value._tag, set: (kind) => shape.set(reshaped(kind, value)) },
          { label: own.kind, options: Array.map(kinds, (kind) => ({ value: kind, label: own.kinds[kind] })) },
        ),
    value._tag === "Line" &&
      fields.integer(
        { path: `${shape.path}.most`, value: value.most, set: (most) => shape.set({ ...value, most }) },
        { label: own.most, hint: own.mostHint(number(longest)) },
      ),
    "pattern" in value &&
      fields.optionalText(
        { path: `${shape.path}.pattern`, value: value.pattern, set: (next) => shape.set({ ...value, pattern: next }) },
        { label: own.pattern, hint: own.patternHint },
      ),
    fields.translated(Form.at(field, "description"), { label: own.description, rows: 2 }),
    pattern !== null && TestValue(h, { props: { id: form.id("test"), label: own.test, shape: value } }),
  ] as const;
};

/** What can be chosen, in one language, with how many have chosen it. Nothing for a field of another kind. */
const choicesTable = <M, Whole extends object>(
  h: Html.H<M>,
  { own, words }: Around,
  texts: StaffTexts,
  form: Fields.Parts<Whole>,
  shape: Form.Cell<ShapeValues, Whole>,
  {
    chosen,
    counted,
    language,
    open,
  }: {
    readonly chosen: FieldView["chosen"];
    /** What the numbers count: customers, services or tickets. */
    readonly counted: string;
    readonly language: Language;
    /** Where the page shows the texts in another language. */
    readonly open: (language: Language) => string;
  },
) => {
  const { value } = shape;
  if (value._tag !== "Choice") return null;
  const fields = Fields.of(h, words, form);
  const choices: Form.Cell<ReadonlyArray<(typeof value.choices)[number]>, Whole> = {
    path: `${shape.path}.choices`,
    value: value.choices,
    // The last one stays, as there is at least one choice.
    set: (next) => (Array.isReadonlyArrayNonEmpty(next) ? shape.set({ ...value, choices: next }) : shape.set(value)),
  };
  const rows = Array.map(Form.entriesOf(choices), (cell, index) => ({ cell, index }));
  return h.div.class("stack").children(
    h.h2(own.choices),
    TextTabs(
      h,
      words,
      texts,
      form,
      {
        language,
        cells: Array.map(rows, ({ cell }) => Form.at(cell, "text")),
        open: (next) => ({ href: open(next) }),
      },
      Table(h, words, {
        rows,
        key: ({ index }) => `${index}`,
        empty: { add: null },
        columns: [
          {
            name: own.name,
            cell: ({ cell }) =>
              h.div
                .class("cell-name")
                .children(
                  fields.textCell(Form.at(cell, "text"), language, { label: own.name, none: cell.value.value }),
                ),
          },
          {
            name: own.choiceValue,
            cell: ({ cell }) =>
              h.div
                .class("cell-field cell-name")
                .children(fields.text(Form.at(cell, "value"), { label: own.choiceValue })),
          },
          {
            name: counted,
            isNumber: true,
            cell: ({ cell }) =>
              words.format.number(Option.getOrElse(Record.get<string, number>(chosen, cell.value.value), () => 0)),
          },
          { name: null, cell: ({ index }) => fields.placing(choices, index, rows.length > 1) },
        ],
      }),
      form.maySend &&
        h.div.class("row").children(fields.changes(own.addChoice, Form.added(choices, { value: "", text: {} }), "add")),
    ),
  );
};

/** What holds for a field, as far as it fits whom the field belongs to. */
const ruleInputs = <M, Whole extends object>(
  h: Html.H<M>,
  { own, whose, words }: Around,
  form: Fields.Parts<Whole>,
  field: Form.Cell<Values, Whole>,
  look: Fields.Sheet,
) => {
  const fields = Fields.of(h, words, form, look);
  const isAddon = whose === "addon";
  const isSecret = field.value.shape._tag === "Password";
  const isSeen = !field.value.staffOnly && !isAddon;
  return [
    isSeen && fields.checkbox(Form.at(field, "required"), { label: own.required }),
    isSeen && whose === "customers" && fields.checkbox(Form.at(field, "asked"), { label: own.askedAtSignUp }),
    isSeen && whose === "product" && fields.checkbox(Form.at(field, "asked"), { label: own.askedAtOrder }),
    !isAddon && fields.checkbox(Form.at(field, "staffOnly"), { label: own.staffOnly }),
    whose !== "department" && !isSecret && fields.checkbox(Form.at(field, "onInvoice"), { label: own.onInvoice }),
    whose === "customers" && !isSecret && fields.checkbox(Form.at(field, "origin"), { label: own.origin }),
    fields.checkbox(Form.at(field, "enabled"), { label: own.enabled }),
  ] as const;
};

/** Whom a new field can be given to. */
export interface Taker {
  readonly owner: NewValues["owner"];
  readonly label: string;
}

const idOf = (owner: NewValues["owner"]): string =>
  Match.valueTags(owner, {
    Customers: () => "customers",
    Department: ({ departmentId }) => departmentId,
    Product: ({ productId }) => productId,
  });

/** The form of a new field, in front of a page. */
export const newFieldInputs =
  <M>(
    h: Html.H<M>,
    words: Wording,
    texts: StaffTexts,
    {
      back,
      language,
      open,
      takers = [],
      whose = whoseOf,
    }: {
      readonly back: string;
      readonly language: Language;
      readonly open: (language: Language) => string;
      /** Among whom one can choose. A page about one of them does not ask. */
      readonly takers?: ReadonlyArray<Taker>;
      readonly whose?: (owner: NewValues["owner"]) => Whose;
    },
  ) =>
  (form: Fields.Parts<NewValues>) => {
    const own = texts.setup.customFields;
    const fields = Fields.of(h, words, form);
    const { whole } = form;
    const { house } = words;
    const around = { own, words, whose: whose(whole.value.owner) };
    const cellFor = (owner: NewValues["owner"]) =>
      agreeing({ ...whole, set: (next) => ({ ...whole.value, ...next, owner }) }, whose(owner));
    const field = cellFor(whole.value.owner);
    const name = fields.cell("name");
    return fields.sections(
      h.div.class("form-pairs").children(
        h.div.class("stack").children(
          Array.isReadonlyArrayNonEmpty(takers) &&
            fields.select(
              {
                path: "owner",
                value: idOf(whole.value.owner),
                set: (id) =>
                  Option.match(
                    Array.findFirst(takers, ({ owner }) => idOf(owner) === id),
                    { onNone: () => whole.value, onSome: ({ owner }) => cellFor(owner).set(field.value) },
                  ),
              },
              {
                label: own.owner,
                options: Array.map(takers, ({ label, owner }) => ({ value: idOf(owner), label })),
              },
            ),
          fields.translated(
            {
              ...name,
              // The key follows the name until someone changes it.
              set: (next) => ({
                ...whole.value,
                name: next,
                key: whole.value.key === keyOf(name.value[house] ?? "") ? keyOf(next[house] ?? "") : whole.value.key,
              }),
            },
            { label: own.name },
          ),
          fields.text(fields.cell("key"), { label: own.key, hint: own.keyHint }),
          ...askedInputs(h, around, form, field, 0),
        ),
      ),
      choicesTable(h, around, texts, form, Form.at(field, "shape"), {
        chosen: {},
        counted: own.filled,
        language,
        open,
      }),
      h.div.class("stack").children(...ruleInputs(h, around, form, field, "pairs")),
      fields.finish(words.messages.common.save, back),
    );
  };

/** A field that is there, as its form begins with it. */
export interface Open {
  readonly field: FieldView;
  readonly whose: Whose;
  /** Where the page is without this field. */
  readonly back: string;
  readonly language: Language;
  readonly open: (language: Language) => string;
}

const countedBy = ({ titles }: StaffTexts, { owner: { _tag } }: FieldView): string =>
  _tag === "Customers" ? titles.Customers : _tag === "Department" ? titles.Tickets : titles.Services;

/** Takes a field away, with everything that was filled in. */
export const Removing = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  { back, field: { filled: values, id, name, owner } }: Pick<Open, "back" | "field">,
) => {
  const own = texts.setup.customFields;
  return RemoveFieldButton(h, {
    key: "remove",
    props: {
      subject: { id, owner, back },
      label: words.messages.common.remove,
      look: "text",
      doubt: {
        question: own.removeQuestion(words.translate(name)),
        ...(values > 0 ? { consequence: own.removeConsequence(words.format.count(values)) } : {}),
      },
    },
  });
};

/** The parts of the form of a field that is there. */
export const fieldParts = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  { field, language, open, whose }: Open,
  look: Fields.Sheet,
) => {
  const own = texts.setup.customFields;
  const fields = Fields.of(h, words, form);
  const around = { own, words, whose };
  const cell = agreeing(form.whole, whose);
  return {
    about: h.div
      .class("form-pairs")
      .children(
        h.div
          .class("stack")
          .children(
            fields.translated(fields.cell("name"), { label: own.name }),
            Kept(h, words, { id: form.id("key"), label: own.key, value: field.key }),
            ...askedInputs(h, around, form, cell, field.filled),
          ),
      ),
    choices: choicesTable(h, around, texts, form, Form.at(cell, "shape"), {
      chosen: field.chosen,
      counted: countedBy(texts, field),
      language,
      open,
    }),
    rules: ruleInputs(h, around, form, cell, look),
  };
};

/** The form of a field in front of a list. */
export const FieldFront = <M>(h: Html.H<M>, words: Wording, texts: StaffTexts, open: Open, onSaved: () => M) =>
  EditFieldForm(h, {
    props: { subject: open.field.id, initial: filled(open.field) },
    onEmit: { Sent: onSaved },
    view: (form) => {
      const fields = Fields.of(h, words, form);
      const { about, choices, rules } = fieldParts(h, words, texts, form, open, "pairs");
      return fields.sections(
        about,
        choices,
        h.div.class("stack").children(...rules),
        fields.finish(words.messages.common.save, open.back, undefined, Removing(h, words, texts, open)),
      );
    },
  });
