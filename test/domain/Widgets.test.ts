/** The code that is copied into the pages of an own website. */
import { assert, describe, it } from "@effect/vitest";

import { CurrencyCode, Slug } from "#domain/Text";
import { codeOf, needsScript, scriptOf, widgetPreviewOf, type WidgetPlaces, type WidgetWords } from "#domain/Widgets";

const words: WidgetWords = {
  extension: "Extension",
  register: "Registration",
  transfer: "Transfer",
  renew: "Renewal",
  domain: "Domain name",
  find: "Search & go",
  signIn: "Sign in",
  signUp: "Create an account",
};

const places: WidgetPlaces = {
  script: "https://my.example/embed.js",
  search: "https://my.example/domains",
  signIn: "https://my.example/login",
  signUp: "https://my.example/register",
};

const starter = Slug.make("starter");

describe("The code of a widget", () => {
  it("names the product, and the period and the currency only where they change something", () => {
    const currency = CurrencyCode.make("JPY");
    assert.isNull(codeOf({ widget: "product" }, words, places));
    assert.strictEqual(
      codeOf({ widget: "product", product: starter }, words, places),
      '<span data-wsctl-price="starter"></span>',
    );
    assert.strictEqual(
      codeOf({ widget: "product", product: starter, cycle: "annually", currency }, words, places),
      '<span data-wsctl-price="starter" data-wsctl-cycle="annually" data-wsctl-currency="JPY"></span>',
    );
    assert.strictEqual(
      codeOf({ widget: "product", part: "name", product: starter, cycle: "annually", currency }, words, places),
      '<span data-wsctl-name="starter"></span>',
    );
  });

  it("writes words and addresses as text, and never as markup", () => {
    const search = codeOf({ widget: "search" }, { ...words, find: '<b>"Go" & find</b>' }, places);
    assert.include(search ?? "", "<button>&lt;b&gt;&quot;Go&quot; &amp; find&lt;/b&gt;</button>");
    assert.strictEqual(scriptOf(places), '<script src="https://my.example/embed.js" defer></script>');
  });

  it("needs the script for what comes from the store", () => {
    assert.isTrue(needsScript({ widget: "product" }));
    assert.isTrue(needsScript({ widget: "extensions" }));
    assert.isFalse(needsScript({ widget: "search" }));
    assert.isFalse(needsScript({ widget: "links" }));
  });

  it("has one address of its preview, whatever is chosen", () => {
    assert.strictEqual(
      widgetPreviewOf({ language: "de", widget: "product", product: starter }),
      "/admin/preview/widget?widget=product&product=starter&language=de",
    );
  });
});
