/** What the pages about one product have in common: its state, the ways between the pages, what waits, and what can be done with it. */
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import type { Failure } from "#components/Failure";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Views } from "#components/Views";
import type { Wording } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { ProductId } from "#domain/Ids";
import type { ProductGroupView } from "#domain/ProductGroups";
import type { ProductDraft, ProductView } from "#domain/Products";
import { isSold, type PublishedProductStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { GetProductDraft } from "./Drafts.ts";
import { GetProduct, ListProductGroups, ProductState } from "./Parts.ts";

class SetProductStatus extends UiHttpApi.CommandService<SetProductStatus>()("staff/SetProductStatus", {
  ...commands,
  group: "catalog",
  endpoint: "setProductStatus",
}) {}
class DuplicateProduct extends UiHttpApi.CommandService<DuplicateProduct>()("staff/DuplicateProduct", {
  ...commands,
  group: "catalog",
  endpoint: "duplicateProduct",
}) {}
class RemoveProduct extends UiHttpApi.CommandService<RemoveProduct>()("staff/RemoveProduct", {
  ...commands,
  group: "catalog",
  endpoint: "removeProduct",
}) {}

/** The pages about a product, in the order of their tabs. */
const tabs = [
  "Product",
  "ProductContent",
  "ProductPrices",
  "ProductDelivery",
  "ProductMatch",
  "ProductFields",
] as const;
type Tab = (typeof tabs)[number];

const About = Schema.Struct({ id: ProductId, isAddon: Schema.Boolean });
type About = typeof About.Type;

const becomes = (status: PublishedProductStatus) =>
  More.doing({ command: SetProductStatus, args: ({ id }: About) => ({ params: { id }, payload: { status } }) });

const Menu = More.make("ProductDeeds", About, {
  list: becomes("listed"),
  unlist: becomes("unlisted"),
  retire: becomes("retired"),
  duplicate: More.doing({
    command: DuplicateProduct,
    args: ({ id }: About) => ({ params: { id } }),
    leadsTo: (id) => StaffRoute.Product.href({ params: { id }, search: { copied: "yes" } }),
  }),
  remove: More.doing({
    command: RemoveProduct,
    args: ({ id }: About) => ({ params: { id } }),
    needs: "catalog.delete",
    leadsTo: (_, { isAddon }) => (isAddon ? StaffRoute.Addons : StaffRoute.Products).href(),
  }),
});

const PutOnSale = Action.make("PutOnSale", ProductId, {
  command: SetProductStatus,
  args: (id) => ({ params: { id }, payload: { status: "listed" as const } }),
});

/** What the pages of a product read. */
interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
  readonly visit: { readonly sees: (tag: StaffRoute["_tag"]) => boolean };
}

const idOf = ({
  props: { route },
}: {
  readonly props: { readonly route: { readonly params: { readonly id: ProductId } } };
}) => ({
  params: { id: route.params.id },
});

/** What every page of a product asks for. */
export const frameQueries = {
  product: { query: GetProduct, args: idOf },
  draft: { query: GetProductDraft, args: idOf },
  groups: { query: ListProductGroups, args: () => ({}) },
};
export const frameLayers = [
  GetProduct.layer,
  GetProductDraft.layer,
  ListProductGroups.layer,
  SetProductStatus.layer,
  DuplicateProduct.layer,
  RemoveProduct.layer,
] as const;

type Found<A> = AsyncResult.AsyncResult<A, Failure>;

/** What is known of the product on each of its pages. */
export interface Known {
  readonly product: ProductView;
  readonly draft: ProductDraft;
  readonly groups: ReadonlyArray<ProductGroupView>;
}

/** Where a product is found in the store, if it stands there. */
export const inStore = ({ groups, product }: Pick<Known, "groups" | "product">): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(product.place),
    Option.flatMap(({ groupId, slug }) =>
      Option.map(
        Array.findFirst(groups, ({ id }) => id === groupId),
        (group) => CustomerRoute.Product.href({ params: { group: group.slug, product: slug } }),
      ),
    ),
  );

/** A page about a product. Its heading is the product, and only the title of the window says which page it is. */
export const ProductPage = <M, C extends View.Content<M, any>>(
  h: Html.H<M>,
  { texts, visit, words }: Reads,
  { draft, groups, product }: { readonly [Key in keyof Known]: Found<Known[Key]> },
  current: Tab,
  view: (known: Known) => C,
) =>
  LoadedPage(h, words, AsyncResult.all({ draft, groups, product }), (known) => {
    const { id, name: names, place, status } = known.product;
    const { catalog: common } = texts;
    const own = common.products;
    const name = words.translate(names);
    const isFirst = current === "Product";
    const waiting = known.draft.changes.length;
    const isPublished = status !== "draft";
    const group = Array.findFirst(known.groups, (one) => one.id === place?.groupId);
    const look = isFirst ? "main" : "side";
    const change = (which: "list" | "retire" | "unlist", entry: Pick<More.Entry, "icon" | "label">) => ({
      name: which,
      success: common.status[which === "list" ? "listed" : which === "unlist" ? "unlisted" : "retired"],
      ...entry,
    });
    return Page(h, {
      props: { title: isFirst ? name : `${own.tabs[current]} · ${name}` },
      view: () =>
        h.section.class("stack-l stack").children(
          Head(h, {
            title: h.h1(name),
            state: ProductState(h, texts, known.product),
            about: Option.match(group, {
              onNone: () => texts.titles.Addons,
              onSome: ({ name: called }) => words.translate(called),
            }),
            actions: [
              waiting > 0 &&
                LinkButton(h, {
                  label: own.publish(words.format.count(waiting)),
                  look,
                  href: StaffRoute.Product.href({ params: { id }, search: { do: "publish" } }),
                }),
              !isPublished &&
                PutOnSale(h, { props: { subject: id, label: own.list, look, success: common.status.listed } }),
              isFirst &&
                known.product.payment._tag === "Recurring" &&
                isPublished &&
                Opening(h, {
                  props: {
                    label: texts.titles.ProductPrice,
                    href: StaffRoute.ProductPrice.href({ params: { id } }),
                    needs: "services.change",
                  },
                }),
              isFirst &&
                isSold(status) &&
                Option.match(inStore(known), {
                  onNone: () => null,
                  onSome: (href) => h.a.class("button").attrs({ href, rel: "external" }).children(common.view),
                }),
              Menu(h, {
                props: {
                  subject: { id, isAddon: place === null },
                  entries: [
                    isPublished && status !== "listed" && change("list", { label: own.list, icon: "check" }),
                    status !== "unlisted" && change("unlist", { label: own.unlist, icon: "minus" }),
                    isPublished &&
                      status !== "retired" && {
                        ...change("retire", { label: own.retire, icon: "suspend" }),
                        doubt: { question: own.retireQuestion(name), consequence: own.retireConsequence },
                      },
                    { name: "duplicate", label: own.duplicate, icon: "copy" },
                    {
                      name: "remove",
                      label: words.messages.common.remove,
                      icon: "delete",
                      isBad: true,
                      doubt: { question: common.question(name), consequence: common.consequence },
                    },
                  ],
                },
              }),
            ],
          }),
          Views(
            h,
            texts.titles.Product,
            Array.map(Array.filter(tabs, visit.sees), (tag) => ({
              label: own.tabs[tag],
              href: StaffRoute[tag].href({ params: { id } }),
              isCurrent: tag === current,
            })),
          ),
          view(known),
        ),
    });
  });
