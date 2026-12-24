/** Makes drafts of products of the packages that a server has. */
import { Array, Option, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { SelectField } from "#components/Control";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Empty } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import { ServerId } from "#domain/Ids";
import { PackageImport, type PackageServer, type PackageView } from "#domain/Packages";
import { limitText } from "#localization/Measures";

import { commands, outside } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Trouble } from "../setup/ServerConnection.ts";
import { GetCatalogChoices, ListProductGroups, newShelf, ShelfFields } from "./Parts.ts";
import { ListPackageServers } from "./ServerPackages.ts";

class GetPackages extends UiHttpApi.QueryService<GetPackages>()("staff/GetPackages", {
  ...outside,
  group: "packages",
  endpoint: "packages",
}) {}
class ImportChosen extends UiHttpApi.CommandService<ImportChosen>()("staff/ImportPackages", {
  ...commands,
  group: "packages",
  endpoint: "importPackages",
}) {}

const ImportForm = Form.about("PackageImportForm", ServerId, {
  input: PackageImport,
  command: ImportChosen,
  args: (payload, id) => ({ params: { id }, payload }),
  needs: "catalog.change",
});

type Values = typeof PackageImport.Encoded;

/** A package that was just chosen. Its product is called the same until somebody says otherwise. */
const chosen = (called: string): Values["packages"][number] => ({
  package: called,
  name: String.capitalize(called),
  monthly: null,
  annually: null,
});

const Message = UiSchema.TaggedEnum({ Picked: { server: Schema.String }, Imported: {} });

const { Products: list } = Router.navigable(StaffRoute);

/** The servers that can tell which packages they have. */
const telling = ({
  choices: { panels },
  servers,
}: {
  readonly choices: CatalogChoices;
  readonly servers: ReadonlyArray<PackageServer>;
}) =>
  Array.filter(servers, ({ module }) =>
    Array.some(panels, ({ name, tellsPackages }) => tellsPackages && name === module),
  );

/** The server that is meant: the one in the address, or else the first. */
const meant = (servers: ReadonlyArray<PackageServer>, wanted: ServerId | undefined) =>
  Option.getOrUndefined(
    Option.orElse(
      Array.findFirst(servers, ({ id }) => id === wanted),
      () => Array.head(servers),
    ),
  );

export const ImportPackages = Html.component({
  name: "ImportPackages",
  props: Schema.Struct({ route: StaffRoute.subset(["ImportPackages"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    choices: { query: GetCatalogChoices, args: () => ({}) },
    servers: { query: ListPackageServers, args: () => ({}) },
    groups: { query: ListProductGroups, args: () => ({}) },
    packages: {
      query: GetPackages,
      args: ({ props: { route }, queries: { choices, servers: all } }) => {
        const servers = Option.map(AsyncResult.value(AsyncResult.all({ choices, servers: all })), telling);
        const server = meant(
          Option.getOrElse(servers, () => []),
          route.search.server,
        );
        return server === undefined ? undefined : { params: { id: server.id } };
      },
    },
  },
})
  .make({
    init: () => null,
    update: ($, message) =>
      $.run(
        Message.match(message, {
          Picked: ({ server }) => PatchAddress.make({ patch: { server }, isStep: false }),
          Imported: () => list.push({ search: { status: "draft" } }),
        }).pipe(Command.asNoop),
      ),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { catalog, titles } = texts;
      const own = catalog.packages;
      const { currencies } = visit.site;
      const back = StaffRoute.Products.href();

      const rows = (
        fields: Fields.Fields<(typeof Message)["Type"], Values>,
        packages: ReadonlyArray<PackageView>,
        taken: Values,
      ) => {
        const cell = fields.cell("packages");
        const entries = Form.entriesOf(cell);
        const currency = Array.findFirst(currencies, ({ code }) => code === taken.currency);
        const entryOf = (called: string) => Array.findFirst(entries, ({ value }) => value.package === called);
        /** The packages by their names alone. One that is taken away loses what was said of its product. */
        const names: Form.Cell<ReadonlyArray<string>, Values> = {
          path: cell.path,
          value: Array.map(cell.value, (one) => one.package),
          set: (next) =>
            cell.set(
              Array.map(next, (called) =>
                Option.match(entryOf(called), { onNone: () => chosen(called), onSome: ({ value }) => value }),
              ),
            ),
        };
        return h.div.class("stack").children(
          fields.everyone(names, Array.map(packages, Struct.get("name")), own.all(format.count(packages.length))),
          Table(h, words, {
            rows: packages,
            key: ({ name }) => name,
            empty: { text: own.none, add: null },
            columns: [
              {
                name: own.package,
                cell: ({ name, products }) =>
                  h.div.children(
                    fields.member(names, name, { label: name }),
                    Array.isReadonlyArrayNonEmpty(products) &&
                      h.div
                        .class("faint small")
                        .children(
                          own.taken(format.list(Array.map(products, (product) => words.translate(product.name)))),
                        ),
                  ),
              },
              ...Array.map(["websites", "disk", "mailboxes", "databases"] as const, (measure) => ({
                name: messages.vocabulary.metric[measure],
                isNumber: true,
                cell: ({ limits: { [measure]: most } }: PackageView) =>
                  most === undefined ? "" : limitText(words, measure, most),
              })),
              {
                name: own.accounts,
                isNumber: true,
                cell: ({ accounts }) => (accounts === null ? "" : format.number(accounts)),
              },
              {
                name: own.product,
                cell: ({ name }) =>
                  Option.match(entryOf(name), {
                    onNone: () => null,
                    onSome: (entry) =>
                      h.div.class("cell-field").children(fields.text(Form.at(entry, "name"), { label: own.product })),
                  }),
              },
              ...Array.map(["monthly", "annually"] as const, (cycle) => ({
                name: messages.vocabulary.cycle[cycle],
                cell: ({ name }: PackageView) =>
                  Option.match(Option.all([entryOf(name), currency]), {
                    onNone: () => null,
                    onSome: ([entry, known]) =>
                      h.div.class("cell-field cell-price").children(
                        fields.optionalAmount(Form.at(entry, cycle), known, {
                          label: messages.vocabulary.cycle[cycle],
                        }),
                      ),
                  }),
              })),
            ],
          }),
        );
      };

      return Page(h, {
        props: { title: titles.ImportPackages },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            Loaded(
              h,
              words,
              AsyncResult.all({
                choices: h.queries.choices,
                groups: h.queries.groups,
                servers: h.queries.servers,
              }),
              ({ choices, groups, servers: all }) => {
                const servers = telling({ choices, servers: all });
                const server = meant(servers, h.props.route.search.server);
                if (server === undefined || !Array.isReadonlyArrayNonEmpty(currencies)) {
                  return Empty(h, {
                    text: own.noServer,
                    add: visit.sees("NewServer")
                      ? { label: titles.NewServer, href: StaffRoute.NewServer.href() }
                      : null,
                  });
                }
                const panelOf = ({ module }: PackageServer) =>
                  Option.match(
                    Array.findFirst(choices.panels, ({ name }) => name === module),
                    { onNone: () => module, onSome: ({ label }) => words.translate(label) },
                  );
                return ImportForm(h, {
                  props: {
                    subject: server.id,
                    initial: { place: newShelf(groups), currency: currencies[0].code, packages: [] },
                    success: own.imported,
                  },
                  onEmit: { Sent: () => Message.Imported() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const { value } = form.whole;
                    return fields.sheet(
                      fields.group(
                        "into",
                        { label: own.source },
                        SelectField(h, words, {
                          id: h.id("server"),
                          label: own.server,
                          name: "server",
                          isRequired: true,
                          options: Array.map(servers, (one) => ({
                            value: one.id,
                            label: `${one.name}, ${panelOf(one)}`,
                          })),
                          value: server.id,
                          onPick: (picked) => Message.Picked({ server: picked }),
                        }),
                        ...ShelfFields(fields, fields.cell("place"), groups, words, texts),
                        currencies.length > 1 &&
                          fields.select(fields.cell("currency"), {
                            label: own.currency,
                            hint: catalog.products.priceHint,
                            options: Array.map(currencies, ({ code }) => ({ value: code, label: code })),
                          }),
                      ),
                      fields.group(
                        "packages",
                        { label: own.packages },
                        Loaded(h, words, h.queries.packages, (seen) =>
                          seen._tag === "Unanswered"
                            ? Trouble(h, texts, seen.server.hostname, seen.trouble)
                            : rows(fields, seen.packages, value),
                        ),
                      ),
                      fields.finish(
                        Array.isReadonlyArrayNonEmpty(value.packages)
                          ? own.submit(format.count(value.packages.length))
                          : titles.ImportPackages,
                        back,
                      ),
                    );
                  },
                });
              },
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetCatalogChoices.layer,
      ListPackageServers.layer,
      ListProductGroups.layer,
      GetPackages.layer,
      ImportChosen.layer,
      PatchAddress.layer,
    ]),
  );
