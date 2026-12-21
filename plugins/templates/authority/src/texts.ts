/** What the plugin says. English is enough, and every other language of wsctl may be added beside it. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** What wsctl calls the plugin and its tax authority. Checks of numbers keep the name, so it never changes. */
export const name = "acme";

export const texts = Plugin.texts({
  en: {
    about: "VAT numbers that Acme knows.",
    authorities: {
      [name]: {
        label: "Acme",
        about: "Whose numbers it knows, and what an operator needs there.",
        settings: { apiKey: { label: "API key", hint: "Where to find it at Acme." } },
      },
    },
  },
});
