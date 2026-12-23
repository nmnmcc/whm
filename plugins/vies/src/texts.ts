/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  authorities: { vies: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "VIES",
    about: "VAT numbers of the European Union and Northern Ireland (XI)",
    settings: {},
  }),
  "zh-Hans": words({
    label: "VIES",
    about: "欧盟和北爱尔兰（XI）的增值税号",
    settings: {},
  }),
  "zh-Hant": words({
    label: "VIES",
    about: "歐盟和北愛爾蘭（XI）的增值稅號",
    settings: {},
  }),
  ja: words({
    label: "VIES",
    about: "EU と北アイルランド（XI）の VAT 番号",
    settings: {},
  }),
  de: words({
    label: "VIES",
    about: "USt-IdNrn. der Europäischen Union und Nordirlands (XI)",
    settings: {},
  }),
  fr: words({
    label: "VIES",
    about: "Numéros de TVA de l’Union européenne et d’Irlande du Nord (XI)",
    settings: {},
  }),
  "pt-BR": words({
    label: "VIES",
    about: "Números de IVA da União Europeia e da Irlanda do Norte (XI)",
    settings: {},
  }),
});
