/** What the plugin says. English is enough, and every other language of wsctl may be added beside it. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** What wsctl calls the plugin and its payment provider. Payments keep the name, so it never changes. */
export const name = "acme";

export const texts = Plugin.texts({
  en: {
    about: "Payments through Acme.",
    gateways: {
      [name]: {
        label: "Acme",
        about: "Customers pay on a page of Acme.",
        pay: "Pay with Acme",
        settings: { apiKey: { label: "API key", hint: "Where to find it at Acme, and what it has to be allowed." } },
      },
    },
  },
});
