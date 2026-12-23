/** What the plugin says. English is enough, and every other language of wsctl may be added beside it. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** What wsctl calls the plugin and its registrar. Domains keep the name, so it never changes. */
export const name = "acme";

export const texts = Plugin.texts({
  en: {
    about: "Domains through Acme.",
    registrars: {
      [name]: {
        label: "Acme",
        about: "You need an account at Acme, and an API key.",
        settings: {
          apiKey: { label: "API key", hint: "Where to find it at Acme, and what it has to be allowed." },
          sandbox: { label: "Test environment", hint: "Nothing is registered in truth there." },
        },
      },
    },
  },
});
