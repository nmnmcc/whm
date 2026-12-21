/** What the own website of the operator can show of the store, as code to copy into its pages. */
import { Array, pipe, Schema, String } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { addressIn } from "#domain/Site";
import { resolve } from "#domain/Translated";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListProducts extends UiHttpApi.QueryService<ListProducts>()("staff/WebsiteProducts", {
  ...queries,
  group: "catalog",
  endpoint: "products",
}) {}

/** Text in the code, which becomes part of a page. */
const escaped = (text: string): string =>
  pipe(
    text,
    String.replaceAll("&", "&amp;"),
    String.replaceAll('"', "&quot;"),
    String.replaceAll("<", "&lt;"),
    String.replaceAll(">", "&gt;"),
  );

const heading = (text: string) => `<th scope="col">${escaped(text)}</th>`;

export const Website = Html.component({
  name: "Website",
  props: Schema.Struct({ route: StaffRoute.subset(["Website"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { products: { query: ListProducts, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: {},
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const own = texts.setup.website;
      const { site } = visit;
      // From the paths of the routes, so that the address is the same on the server and in the browser.
      const at = (path: string) => escaped(addressIn(site, path));
      const block = (title: string, hint: string | null, code: string) =>
        h.section.class("stack").children(
          h.h2(title),
          hint !== null && h.p.class("faint").children(hint),
          // Their title tells the blocks apart, as they are all in the same page.
          Copyable(h, { key: title, props: { text: code } }),
        );
      return Page(h, {
        props: { title: texts.titles.Website },
        view: (page) =>
          h.section.class("stack stack-l").children(
            h.div
              .class("stack")
              .children(
                page.title(h.h1),
                h.p(own.intro),
                h.p(
                  own.websites,
                  " ",
                  h.a
                    .attr("href", StaffRoute.Settings.href({ params: { section: "web" } }))
                    .children(texts.settings.section.web),
                ),
              ),
            block(own.script, own.scriptHint, `<script src="${escaped(addressIn(site, "/embed.js"))}" defer></script>`),
            Loaded(h, words, h.queries.products, (products) =>
              h.section.class("stack").children(
                h.h2(own.prices),
                h.p.class("faint").children(own.pricesHint),
                h.ul.class("stack").children(
                  // Add-ons have no page in the store, and so no price to show elsewhere.
                  Array.flatMap(products, ({ id, name, place, retired }) =>
                    retired || place === null
                      ? []
                      : [
                          h.li.key(id).children(
                            h.span(resolve(name, [words.house])),
                            " ",
                            Copyable(h, {
                              key: id,
                              props: { text: `<span data-wsctl-price="${place.slug}"></span>` },
                            }),
                          ),
                        ],
                  ),
                ),
              ),
            ),
            block(
              own.extensions,
              own.extensionsHint,
              `<table data-wsctl-extensions><thead><tr>${heading(own.extension)}${heading(own.register)}${heading(own.transfer)}${heading(own.renew)}</tr></thead></table>`,
            ),
            block(
              own.search,
              null,
              `<form action="${at(CustomerRoute.routes.DomainSearch.path)}" method="get"><input type="search" name="name" aria-label="${escaped(own.domain)}" required> <button>${escaped(own.find)}</button></form>`,
            ),
            block(
              own.links,
              null,
              `<a href="${at(CustomerRoute.routes.SignIn.path)}">${escaped(own.signIn)}</a> <a href="${at(CustomerRoute.routes.Register.path)}">${escaped(own.signUp)}</a>`,
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListProducts.layer]));
