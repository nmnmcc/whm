/** What a file to download is made of, for a new one as well as for one that is there. */
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Enclosures } from "#components/Files";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { AddonEntry } from "#domain/Addons";
import type { CategoryRecord } from "#domain/Content";
import { type DownloadAccess, DownloadInput } from "#domain/Downloads";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { ProductChecks, type Shelves } from "../catalog/Parts.ts";
import { choicesOf, placesOf } from "./Sections.ts";

export const Input = Schema.Struct({ download: DownloadInput, enclosures: Enclosures });
export type Values = typeof Input.Encoded;
type Access = typeof DownloadAccess.Encoded;

/** What can be in a package or not. Not everyone who writes the help may see the catalogue. */
export type Goods = Option.Option<Shelves & { readonly addons: ReadonlyArray<AddonEntry> }>;

interface Found<E> {
  readonly addons: AsyncResult.AsyncResult<ReadonlyArray<AddonEntry>, E>;
  readonly groups: AsyncResult.AsyncResult<Shelves["groups"], E>;
  readonly products: AsyncResult.AsyncResult<Shelves["products"], E>;
}
/** What was found of the catalogue. */
export const goodsIn = <E>({ addons, groups, products }: Found<E>): Goods =>
  AsyncResult.value(AsyncResult.all({ addons, groups, products }));

/** For whom a file is at first, if others than before shall have it. */
const blankAccess = (tag: Access["_tag"]): Access =>
  tag === "Owners" ? { _tag: tag, products: [], addons: [] } : { _tag: tag };

export const DownloadFields = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Values>,
  {
    back,
    categories,
    goods,
    stored,
  }: {
    readonly categories: ReadonlyArray<typeof CategoryRecord.Type>;
    readonly goods: Goods;
    /** The name of the file that is there already. */
    readonly stored: string | null;
    readonly back: string;
  },
) => {
  const fields = Fields.of(h, words, form);
  const { announcements, articles, categories: sections, downloads: own } = texts.content;
  const { readers } = words.messages.vocabulary;
  const download = fields.cell("download");
  const access = Form.at(download, "access");
  const { value } = access;

  return fields.form(
    fields.translated(Form.at(download, "title"), { label: announcements.title }),
    fields.select(Form.at(download, "categoryId"), {
      label: articles.category,
      options: choicesOf(placesOf(words, categories)),
    }),
    fields.translated(Form.at(download, "body"), { label: own.description, rows: 3 }),
    fields.files(fields.cell("enclosures"), { label: own.file, hint: stored === null ? undefined : own.replace }),
    fields.optionalText(Form.at(download, "url"), { label: own.url, hint: own.urlHint, type: "url" }),
    fields.select(
      { path: access.path, value: value._tag, set: (tag) => access.set(blankAccess(tag)) },
      {
        label: own.access,
        options: [
          { value: "Everyone", label: readers.everyone },
          { value: "Customers", label: readers.customers },
          ...(Option.isSome(goods) || value._tag === "Owners" ? [{ value: "Owners", label: own.owners } as const] : []),
          { value: "Nobody", label: readers.nobody },
        ],
      },
    ),
    value._tag === "Owners" &&
      Option.match(goods, {
        onNone: () => null,
        onSome: ({ addons, ...shelves }) => {
          const owners = { ...access, value };
          return h.div
            .key("owners")
            .class("stack")
            .children(
              ProductChecks(h, words, fields, Form.at(owners, "products"), shelves, {
                label: own.products,
                hint: own.ownersHint,
              }),
              Array.isReadonlyArrayNonEmpty(addons) &&
                fields.checks(Form.at(owners, "addons"), {
                  label: own.addons,
                  options: pipe(
                    addons,
                    Array.map(({ id, name }) => ({ value: id, label: words.translate(name) })),
                  ),
                }),
            );
        },
      }),
    fields.integer(Form.at(download, "position"), { label: sections.position, hint: sections.positionHint }),
    fields.finish(words.messages.common.save, back),
  );
};
