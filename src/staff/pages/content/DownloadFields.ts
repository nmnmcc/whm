/** What a file to download is made of, for a new one as well as for one that is there. */
import { type Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Enclosures } from "#components/Files";
import * as Form from "#components/Form";
import { Breaking, Day } from "#components/Show";
import { Rows } from "#components/Table";
import type { Wording } from "#components/Words";
import type { CategoryRecord } from "#domain/Content";
import { DownloadAccess, type DownloadDetails, DownloadInput, type FormerFile, formerFor } from "#domain/Downloads";
import { addressIn, type SiteView } from "#domain/Site";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { addresses } from "../../Client.ts";
import { ProductChecks, type Shelves } from "../catalog/Parts.ts";
import { choicesOf, placesOf } from "./Sections.ts";

export const Input = Schema.Struct({ download: DownloadInput, enclosures: Enclosures });
export type Values = typeof Input.Encoded;
type Access = typeof DownloadAccess.Encoded;

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
  readonly visit: { readonly site: SiteView };
}

/** What can be in a package or not. Not everyone who writes the help may see the catalogue. */
export type Goods = Option.Option<Shelves>;

interface Found<E> {
  readonly groups: AsyncResult.AsyncResult<Shelves["groups"], E>;
  readonly products: AsyncResult.AsyncResult<Shelves["products"], E>;
}
/** What was found of the catalogue. */
export const goodsIn = <E>({ groups, products }: Found<E>): Goods =>
  AsyncResult.value(AsyncResult.all({ groups, products }));

/** For whom a file is at first, if others than before shall have it. */
const blankAccess = (tag: Access["_tag"]): Access => (tag === "Owners" ? { _tag: tag, products: [] } : { _tag: tag });

/** The file that is there and those that it has taken the place of, each to be looked at. */
const Versions = <M>(
  h: Html.H<M>,
  { texts, visit, words }: Reads,
  { file, former, id }: { readonly file: NonNullable<DownloadDetails["file"]> } & Omit<DownloadDetails, "file">,
) => {
  const { downloads: own, pictures } = texts.content;
  const { format } = words;
  const rows: Array.NonEmptyReadonlyArray<Pick<FormerFile, "name" | "size"> & Partial<FormerFile>> = [file, ...former];
  return h.div.class("stack stack-s").children(
    h.h3(own.versions),
    Rows(h, words, {
      rows,
      isNarrow: true,
      key: ({ id: version }) => version ?? "",
      columns: [
        {
          name: own.file,
          cell: ({ id: version, name }) =>
            h.a
              .attrs({
                href: addressIn(
                  visit.site,
                  addresses.staffContent.downloadFile({
                    params: { id },
                    query: version === undefined ? {} : { former: version },
                  }),
                ),
                rel: "external",
                download: "",
              })
              .children(Breaking(h, name)),
        },
        { name: pictures.size, isNumber: true, cell: ({ size }) => format.fileSize(size) },
        {
          name: own.keptUntil,
          isNumber: true,
          cell: ({ keptUntil }) => keptUntil !== undefined && Day(h, words, format.dayOf(keptUntil)),
        },
      ],
    }),
  );
};

const isSame = Schema.toEquivalence(Schema.toEncoded(DownloadAccess));

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- The page sees through it what the buttons need.
export const DownloadFields = <M, More extends View.Children<M> = []>(
  h: Html.H<M>,
  reads: Reads,
  form: Fields.Parts<Values>,
  {
    back,
    categories,
    goods,
    known,
  }: {
    readonly categories: ReadonlyArray<CategoryRecord>;
    readonly goods: Goods;
    /** What is there already, unless the file is new. */
    readonly known: DownloadDetails | null;
    readonly back: string;
  },
  ...more: More
) => {
  const { texts, words } = reads;
  const fields = Fields.of(h, words, form);
  const { announcements, articles, categories: sections, downloads: own } = texts.content;
  const { format, messages } = words;
  const { readers } = messages.vocabulary;
  const download = fields.cell("download");
  const access = Form.at(download, "access");
  const { value } = access;
  const file = known?.file ?? null;
  // How many services that are is known of those who have it now, and not of others that are being chosen.
  const services = known !== null && isSame(known.access, value) ? known.services : null;

  return fields.form(
    fields.files(fields.cell("enclosures"), {
      label: own.file,
      hint: file === null ? undefined : own.replace(format.number(formerFor)),
    }),
    fields.optionalText(Form.at(download, "url"), { label: own.url, type: "url" }),
    fields.translated(Form.at(download, "title"), { label: announcements.title }),
    fields.select(Form.at(download, "categoryId"), {
      label: articles.category,
      options: choicesOf(placesOf(words, categories)),
    }),
    fields.translated(Form.at(download, "body"), { label: own.description, rows: 3 }),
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
        onSome: (shelves) =>
          h.div.key("owners").children(
            ProductChecks(h, words, texts, fields, Form.at({ ...access, value }, "products"), shelves, {
              label: own.products,
              ...(services === null ? {} : { hint: own.services(format.count(services)) }),
            }),
          ),
      }),
    fields.integer(Form.at(download, "position"), { label: sections.position }),
    known !== null && file !== null && Versions(h, reads, { ...known, file }),
    fields.finish(messages.common.save, back, undefined, ...more),
  );
};
