/** The custom fields of customers, of a department and of a product: what is asked, of whom, and where it shows. */
import { Array, Match, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge } from "#components/Show";
import { Table } from "#components/Table";
import { Words, type Wording } from "#components/Words";
import { FieldInput, type FieldView, longest } from "#domain/CustomFields";
import { DepartmentId, FieldId, ProductId } from "#domain/Ids";
import { SoundField } from "#domain/Questions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetProduct } from "../catalog/Parts.ts";
import { ListDepartments } from "../support/Desk.ts";

type Values = typeof FieldInput.Encoded;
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

const blank: Values = {
  key: "",
  name: {},
  description: {},
  shape: { _tag: "Line", most: 100, pattern: null },
  staffOnly: false,
  required: false,
  asked: true,
  onInvoice: false,
  origin: false,
  position: 0,
};

const filled = Form.filled(FieldInput);

/** Whose fields a page shows, which decides what they can be. */
type Whose = "customers" | "department" | "product" | "addon";

type Own = StaffTexts["setup"]["customFields"];

/** What the kind of a field needs besides its name. */
const shapeInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  own: Own,
  form: Fields.Fields<M, Values>,
  cell: Form.Cell<ShapeValues, Values>,
) => {
  const patternOf = (shape: Extract<ShapeValues, { readonly pattern: string | null }>) =>
    form.optionalText(
      { path: `${cell.path}.pattern`, value: shape.pattern, set: (pattern) => cell.set({ ...shape, pattern }) },
      { label: own.pattern, hint: own.patternHint },
    );
  return Match.valueTags(cell.value, {
    Line: (line) => [
      form.integer(
        { path: `${cell.path}.most`, value: line.most, set: (most) => cell.set({ ...line, most }) },
        { label: own.most, hint: own.mostHint(words.format.number(longest)) },
      ),
      patternOf(line),
    ],
    Lines: (lines) => [patternOf(lines)],
    Password: (password) => [patternOf(password)],
    Choice: (choice) => [
      form.entries(
        {
          path: `${cell.path}.choices`,
          value: choice.choices,
          // The last one stays, as there is at least one choice.
          set: (choices) =>
            Array.isReadonlyArrayNonEmpty(choices) ? cell.set({ ...choice, choices }) : cell.set(choice),
        },
        {
          label: own.choices,
          hint: own.choicesHint,
          add: own.addChoice,
          blank: { value: "", text: {} },
          isOrdered: true,
          entry: (each) =>
            h.div
              .class("stack")
              .children(
                form.text(Form.at(each, "value"), { label: own.choiceValue }),
                form.translated(Form.at(each, "text"), { label: own.choiceText }),
              ),
        },
      ),
    ],
    Link: () => [],
    Tick: () => [],
    Country: () => [],
  });
};

/** Leaves out what does not go with the rest, as the form does not show it then: staff are not made to fill in, and a password is told nowhere. */
const agreeing = <A>(cell: Form.Cell<A, Values>): Form.Cell<A, Values> => ({
  ...cell,
  set: (value) => {
    const values = cell.set(value);
    const isSecret = values.shape._tag === "Password";
    return {
      ...values,
      required: values.required && !values.staffOnly,
      onInvoice: values.onInvoice && !isSecret,
      origin: values.origin && !isSecret,
    };
  },
});

/** The form of a field, the same for every owner, with what fits the owner. */
const fieldInputs =
  <M>(h: Html.H<M>, words: Wording, own: Own, whose: Whose, back: string) =>
  (parts: Fields.Parts<Values>) => {
    const form = Fields.of(h, words, parts);
    const shape = form.cell("shape");
    const isAddon = whose === "addon";
    const isSecret = shape.value._tag === "Password";
    const isSeen = !form.cell("staffOnly").value && !isAddon;
    return form.form(
      form.translated(form.cell("name"), { label: own.name }),
      form.text(form.cell("key"), { label: own.key, hint: own.keyHint }),
      form.select(
        agreeing({
          path: "shape._tag",
          value: shape.value._tag,
          set: (kind) => shape.set(reshaped(kind, shape.value)),
        }),
        { label: own.kind, options: Array.map(kinds, (value) => ({ value, label: own.kinds[value] })) },
      ),
      ...shapeInputs(h, words, own, form, shape),
      form.translated(form.cell("description"), { label: own.description, hint: own.descriptionHint, rows: 2 }),
      !isAddon && form.checkbox(agreeing(form.cell("staffOnly")), { label: own.staffOnly, hint: own.staffOnlyHint }),
      isSeen && form.checkbox(form.cell("required"), { label: own.required, hint: own.requiredHint }),
      isSeen &&
        whose === "customers" &&
        form.checkbox(form.cell("asked"), { label: own.askedAtSignUp, hint: own.askedAtSignUpHint }),
      isSeen &&
        whose === "product" &&
        form.checkbox(form.cell("asked"), { label: own.askedAtOrder, hint: own.askedAtOrderHint }),
      whose !== "department" &&
        !isSecret &&
        form.checkbox(form.cell("onInvoice"), {
          label: own.onInvoice,
          hint: whose === "customers" ? own.onInvoiceOfCustomers : own.onInvoiceOfServices,
        }),
      whose === "customers" &&
        !isSecret &&
        form.checkbox(form.cell("origin"), { label: own.origin, hint: own.originHint }),
      form.integer(form.cell("position"), { label: own.position, hint: own.positionHint }),
      form.finish(words.messages.common.save, back),
    );
  };

/** What the list says of each field. The button that removes it follows them. */
const fieldColumns = <M>(h: Html.H<M>, words: Wording, own: Own, whose: Whose, hrefOf: (field: FieldId) => string) => {
  const where = (field: FieldView) =>
    whose === "addon" || field.staffOnly
      ? Badge(h, "quiet", own.staffOnly)
      : whose === "department"
        ? Badge(h, "good", own.withTicket)
        : field.asked
          ? Badge(h, "good", whose === "customers" ? own.atSignUp : own.atOrder)
          : Badge(h, "quiet", whose === "customers" ? own.inProfile : own.byStaff);
  return [
    {
      name: own.name,
      cell: (field: FieldView) => h.a.attr("href", hrefOf(field.id)).children(words.translate(field.name)),
    },
    { name: own.key, cell: ({ key }: FieldView) => h.code(key) },
    { name: own.kind, cell: ({ shape }: FieldView) => own.kinds[shape._tag] },
    {
      name: own.where,
      cell: (field: FieldView) =>
        h.span
          .class("row")
          .children(
            where(field),
            field.required && Badge(h, "warn", own.required),
            field.onInvoice && Badge(h, "quiet", own.onInvoice),
            field.origin && Badge(h, "quiet", own.originShort),
          ),
    },
  ] as const;
};

class ListCustomerFields extends UiHttpApi.QueryService<ListCustomerFields>()("staff/ListCustomerFields", {
  ...queries,
  group: "fields",
  endpoint: "customerFields",
}) {}
class AddCustomerField extends UiHttpApi.CommandService<AddCustomerField>()("staff/AddCustomerField", {
  ...commands,
  group: "fields",
  endpoint: "addCustomerField",
}) {}
class EditCustomerField extends UiHttpApi.CommandService<EditCustomerField>()("staff/EditCustomerField", {
  ...commands,
  group: "fields",
  endpoint: "editCustomerField",
}) {}
class RemoveCustomerField extends UiHttpApi.CommandService<RemoveCustomerField>()("staff/RemoveCustomerField", {
  ...commands,
  group: "fields",
  endpoint: "removeCustomerField",
}) {}
class ListDepartmentFields extends UiHttpApi.QueryService<ListDepartmentFields>()("staff/ListDepartmentFields", {
  ...queries,
  group: "fields",
  endpoint: "departmentFields",
}) {}
class AddDepartmentField extends UiHttpApi.CommandService<AddDepartmentField>()("staff/AddDepartmentField", {
  ...commands,
  group: "fields",
  endpoint: "addDepartmentField",
}) {}
class EditDepartmentField extends UiHttpApi.CommandService<EditDepartmentField>()("staff/EditDepartmentField", {
  ...commands,
  group: "fields",
  endpoint: "editDepartmentField",
}) {}
class RemoveDepartmentField extends UiHttpApi.CommandService<RemoveDepartmentField>()("staff/RemoveDepartmentField", {
  ...commands,
  group: "fields",
  endpoint: "removeDepartmentField",
}) {}
class ListProductFields extends UiHttpApi.QueryService<ListProductFields>()("staff/ListProductFields", {
  ...queries,
  group: "productFields",
  endpoint: "list",
}) {}
class AddProductField extends UiHttpApi.CommandService<AddProductField>()("staff/AddProductField", {
  ...commands,
  group: "productFields",
  endpoint: "add",
}) {}
class EditProductField extends UiHttpApi.CommandService<EditProductField>()("staff/EditProductField", {
  ...commands,
  group: "productFields",
  endpoint: "edit",
}) {}
class RemoveProductField extends UiHttpApi.CommandService<RemoveProductField>()("staff/RemoveProductField", {
  ...commands,
  group: "productFields",
  endpoint: "remove",
}) {}

const AddCustomerForm = Form.make("AddCustomerFieldForm", {
  input: SoundField,
  command: AddCustomerField,
  args: (payload) => ({ payload }),
});
const EditCustomerForm = Form.about("EditCustomerFieldForm", FieldId, {
  input: SoundField,
  command: EditCustomerField,
  args: (payload, field) => ({ params: { field }, payload }),
});
const RemoveCustomerButton = Action.make("RemoveCustomerFieldButton", FieldId, {
  command: RemoveCustomerField,
  needs: "settings.delete",
  args: (field) => ({ params: { field } }),
});

const OfDepartment = Schema.Struct({ id: DepartmentId, field: FieldId });
const AddDepartmentForm = Form.about("AddDepartmentFieldForm", DepartmentId, {
  input: SoundField,
  command: AddDepartmentField,
  args: (payload, id) => ({ params: { id }, payload }),
});
const EditDepartmentForm = Form.about("EditDepartmentFieldForm", OfDepartment, {
  input: SoundField,
  command: EditDepartmentField,
  args: (payload, params) => ({ params, payload }),
});
const RemoveDepartmentButton = Action.make("RemoveDepartmentFieldButton", OfDepartment, {
  command: RemoveDepartmentField,
  needs: "settings.delete",
  args: (params) => ({ params }),
});

const OfProduct = Schema.Struct({ id: ProductId, field: FieldId });
const AddProductForm = Form.about("AddProductFieldForm", ProductId, {
  input: SoundField,
  command: AddProductField,
  args: (payload, id) => ({ params: { id }, payload }),
});
const EditProductForm = Form.about("EditProductFieldForm", OfProduct, {
  input: SoundField,
  command: EditProductField,
  args: (payload, params) => ({ params, payload }),
});
const RemoveProductButton = Action.make("RemoveProductFieldButton", OfProduct, {
  command: RemoveProductField,
  needs: "catalog.delete",
  args: (params) => ({ params }),
});

const { CustomFields: customFields, ProductFields: productFields } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

/** The fields of customers, or of the department that the address names. */
export const CustomFields = Html.component({
  name: "CustomFields",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomFields"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    customers: {
      query: ListCustomerFields,
      args: ({ props }) => (props.route.search.department === undefined ? {} : undefined),
    },
    department: {
      query: ListDepartmentFields,
      args: ({ props }) =>
        pipe(
          Option.fromUndefinedOr(props.route.search.department),
          Option.map((id) => ({ params: { id } })),
          Option.getOrUndefined,
        ),
    },
    departments: { query: ListDepartments, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) =>
        $.run(customFields.push({ search: Struct.omit($.props.route.search, ["edit"]) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.customFields;
      const { remove } = words.messages.common;
      const { department: departmentId, edit } = h.props.route.search;
      const listed = Struct.omit(h.props.route.search, ["edit"]);
      const hrefOf = (next: FieldId | "new") => StaffRoute.CustomFields.href({ search: { ...listed, edit: next } });
      const back = StaffRoute.CustomFields.href({ search: listed });
      const saved = { Sent: () => Message.Saved() };
      const about = pipe(
        Option.fromUndefinedOr(departmentId),
        Option.flatMap((id) =>
          Option.flatMap(AsyncResult.value(h.queries.departments), (all) =>
            Array.findFirst(all, (each) => each.id === id),
          ),
        ),
        Option.match({
          onNone: () => own.ofCustomers,
          onSome: ({ name }) => own.ofDepartment(words.translate(name)),
        }),
      );
      const add = { label: own.add, href: hrefOf("new") };
      return Page(h, {
        props: { title: texts.titles.CustomFields },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add, about),
            departmentId === undefined
              ? Loaded(h, words, h.queries.customers, (fields) =>
                  h.div.class("stack").children(
                    Editing(h, edit, fields, {
                      adding: {
                        title: own.add,
                        form: () =>
                          AddCustomerForm(h, {
                            props: { subject: null, initial: blank },
                            onEmit: saved,
                            view: fieldInputs(h, words, own, "customers", back),
                          }),
                      },
                      changing: {
                        title: own.edit,
                        form: (field) =>
                          EditCustomerForm(h, {
                            props: { subject: field.id, initial: filled(field) },
                            onEmit: saved,
                            view: fieldInputs(h, words, own, "customers", back),
                          }),
                      },
                    }),
                    Table(h, words, {
                      rows: fields,
                      key: (field) => field.id,
                      empty: { text: own.empty, add: null },
                      columns: [
                        ...fieldColumns(h, words, own, "customers", hrefOf),
                        {
                          name: null,
                          cell: (field) =>
                            RemoveCustomerButton(h, {
                              key: field.id,
                              props: { subject: field.id, label: remove, look: "plain" },
                            }),
                        },
                      ],
                    }),
                  ),
                )
              : Loaded(h, words, h.queries.department, (fields) =>
                  h.div.class("stack").children(
                    Editing(h, edit, fields, {
                      adding: {
                        title: own.add,
                        form: () =>
                          AddDepartmentForm(h, {
                            props: { subject: departmentId, initial: blank },
                            onEmit: saved,
                            view: fieldInputs(h, words, own, "department", back),
                          }),
                      },
                      changing: {
                        title: own.edit,
                        form: (field) =>
                          EditDepartmentForm(h, {
                            props: { subject: { id: departmentId, field: field.id }, initial: filled(field) },
                            onEmit: saved,
                            view: fieldInputs(h, words, own, "department", back),
                          }),
                      },
                    }),
                    Table(h, words, {
                      rows: fields,
                      key: (field) => field.id,
                      empty: { text: own.empty, add: null },
                      columns: [
                        ...fieldColumns(h, words, own, "department", hrefOf),
                        {
                          name: null,
                          cell: (field) =>
                            RemoveDepartmentButton(h, {
                              key: field.id,
                              props: { subject: { id: departmentId, field: field.id }, label: remove, look: "plain" },
                            }),
                        },
                      ],
                    }),
                  ),
                ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListCustomerFields.layer,
      AddCustomerField.layer,
      EditCustomerField.layer,
      RemoveCustomerField.layer,
      ListDepartmentFields.layer,
      AddDepartmentField.layer,
      EditDepartmentField.layer,
      RemoveDepartmentField.layer,
      ListDepartments.layer,
    ]),
  );

/** The fields of a product, asked at its order and kept with its services; those of an add-on are only for staff. */
export const ProductFields = Html.component({
  name: "ProductFields",
  props: Schema.Struct({ route: StaffRoute.subset(["ProductFields"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    fields: { query: ListProductFields, args: ({ props }) => ({ params: props.route.params }) },
    product: { query: GetProduct, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(productFields.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.setup.customFields;
      const { params, search } = h.props.route;
      const { id } = params;
      const hrefOf = (next: FieldId | "new") => StaffRoute.ProductFields.href({ params, search: { edit: next } });
      const back = StaffRoute.ProductFields.href({ params });
      const saved = { Sent: () => Message.Saved() };
      const both = AsyncResult.all({ fields: h.queries.fields, product: h.queries.product });
      return Page(h, {
        props: { title: texts.titles.ProductFields },
        view: (page) =>
          Loaded(h, words, both, ({ fields, product }) => {
            // An add-on is not ordered on a page of its own, so nothing of it is asked there.
            const whose: Whose = product.place === null ? "addon" : "product";
            const inputs = fieldInputs(h, words, own, whose, back);
            const name = words.translate(product.name);
            return h.section.class("stack").children(
              Heading(
                h,
                page.title(h.h1),
                { label: own.add, href: hrefOf("new") },
                whose === "addon" ? own.ofAddon(name) : own.ofProduct(name),
              ),
              Editing(h, search.edit, fields, {
                adding: {
                  title: own.add,
                  form: () =>
                    AddProductForm(h, {
                      props: { subject: id, initial: { ...blank, staffOnly: whose === "addon" } },
                      onEmit: saved,
                      view: inputs,
                    }),
                },
                changing: {
                  title: own.edit,
                  form: (field) =>
                    EditProductForm(h, {
                      props: { subject: { id, field: field.id }, initial: filled(field) },
                      onEmit: saved,
                      view: inputs,
                    }),
                },
              }),
              Table(h, words, {
                rows: fields,
                key: (field) => field.id,
                empty: { text: own.empty, add: null },
                columns: [
                  ...fieldColumns(h, words, own, whose, hrefOf),
                  {
                    name: null,
                    cell: (field) =>
                      RemoveProductButton(h, {
                        key: field.id,
                        props: { subject: { id, field: field.id }, label: words.messages.common.remove, look: "plain" },
                      }),
                  },
                ],
              }),
            );
          }),
      });
    },
  })
  .pipe(
    Component.provide([
      ListProductFields.layer,
      AddProductField.layer,
      EditProductField.layer,
      RemoveProductField.layer,
      GetProduct.layer,
    ]),
  );
