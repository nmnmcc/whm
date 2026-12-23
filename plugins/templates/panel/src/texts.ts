/** What the plugin says. English is enough, and every other language of wsctl may be added beside it. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** What wsctl calls the plugin and its panel. Servers and products keep the name, so it never changes. */
export const name = "acme";

export const texts = Plugin.texts({
  en: {
    about: "Hosting accounts at Acme.",
    panels: {
      [name]: {
        label: "Acme",
        about: "The panel Acme, version 1 and later.",
        access: { key: { label: "API token", hint: "Where to find it at Acme, and what it has to be allowed." } },
        settings: { plan: { label: "Plan", hint: "The name of a plan that you have made at Acme." } },
      },
    },
  },
});
