/**
 * What other makers need on the pages for customers: the script of the statistics, and the hosts that the pages let in.
 */
import { Array, Effect, Schema } from "effect";

import { Statistics, type StatisticsService } from "#domain/Others";
import type { Settings } from "#domain/Settings";

import type { Admitted } from "./http/Policy.ts";

/** Where Google Analytics loads from and sends to, as Google says. */
const google = ["https://*.googletagmanager.com", "https://*.google-analytics.com", "https://*.analytics.google.com"];

/** The hosts of other makers that the pages for customers may use. */
export const admittedBy = ({ ownScript, statistics }: Settings): Admitted => ({
  hosts: [
    ...(statistics === null ? [] : statistics._tag === "Google" ? google : [statistics.url.origin]),
    ...(ownScript === null ? [] : Array.map(ownScript.hosts, (host) => `https://${host}`)),
  ],
  isStyled: ownScript?.styles ?? false,
});

/** What each script needs: one that loads another, and one that hears of paid orders. */
const common = `"use strict";
const load = (src, data = {}) => {
  const script = document.createElement("script");
  script.async = true;
  Object.assign(script.dataset, data);
  script.src = src;
  document.head.append(script);
};
const paid = (tell) => addEventListener("wsctl:paid", ({ detail }) => tell(detail));
/** An address below which the service has its files. */
const below = (url) => (url.endsWith("/") ? url : url + "/");
`;

const scripts: Readonly<Record<StatisticsService, string>> = {
  Google: `
window.dataLayer = window.dataLayer || [];
function gtag() {
  dataLayer.push(arguments);
}
gtag("js", new Date());
gtag("config", settings.measurementId);
load("https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(settings.measurementId));
paid((order) =>
  gtag("event", "purchase", {
    transaction_id: order.number,
    value: Number(order.value),
    currency: order.currency,
    items: order.items.map((item) => ({
      item_id: item.id,
      item_name: item.name,
      item_category: item.category,
      price: Number(item.price),
      quantity: 1,
    })),
  }),
);
`,
  Matomo: `
const address = below(settings.url);
const _paq = (window._paq = window._paq || []);
const track = (...calls) => calls.forEach((call) => _paq.push(call));
track(["setTrackerUrl", address + "matomo.php"], ["setSiteId", String(settings.site)]);
track(["trackPageView"], ["enableLinkTracking"]);
load(address + "matomo.js");
// The pages change without loading, and each change is a page that is seen. Its title follows.
let seen = location.href;
const shown = () =>
  setTimeout(() => {
    if (location.href === seen) return;
    track(["setReferrerUrl", seen], ["setCustomUrl", location.href], ["setDocumentTitle", document.title]);
    track(["trackPageView"]);
    seen = location.href;
  }, 500);
const pushState = history.pushState.bind(history);
history.pushState = (...args) => {
  pushState(...args);
  shown();
};
addEventListener("popstate", shown);
paid((order) => {
  for (const item of order.items) {
    track(["addEcommerceItem", item.id, item.name, item.category, Number(item.price), 1]);
  }
  track(["trackEcommerceOrder", order.number, Number(order.value)]);
});
`,
  Plausible: `
window.plausible =
  window.plausible ||
  function () {
    (window.plausible.q = window.plausible.q || []).push(arguments);
  };
load(below(settings.url) + "js/script.revenue.js", { domain: settings.domain });
paid((order) => plausible("Purchase", { revenue: { currency: order.currency, amount: Number(order.value) } }));
`,
};

const encode = Schema.encodeEffect(Schema.fromJsonString(Statistics));

/** The script that counts visits, with what identifies the site at the service. */
export const statisticsScript = (statistics: Statistics) =>
  Effect.map(
    Effect.orDie(encode(statistics)),
    (settings) => `${common}const settings = ${settings};\n${scripts[statistics._tag]}`,
  );
