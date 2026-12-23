/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  accessPoints: { einvoicebe: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "e-invoice.be",
    about: "Access point in Belgium",
    settings: {
      apiKey: {
        label: "API key",
        hint: "API settings",
      },
    },
  }),
  "zh-Hans": words({
    label: "e-invoice.be",
    about: "比利时的接入点",
    settings: {
      apiKey: {
        label: "API 密钥",
      },
    },
  }),
  "zh-Hant": words({
    label: "e-invoice.be",
    about: "比利時的存取點",
    settings: {
      apiKey: {
        label: "API 金鑰",
      },
    },
  }),
  ja: words({
    label: "e-invoice.be",
    about: "ベルギーのアクセスポイント",
    settings: {
      apiKey: {
        label: "API キー",
      },
    },
  }),
  de: words({
    label: "e-invoice.be",
    about: "Zugangspunkt in Belgien",
    settings: {
      apiKey: {
        label: "API-Schlüssel",
      },
    },
  }),
  fr: words({
    label: "e-invoice.be",
    about: "Point d’accès en Belgique",
    settings: {
      apiKey: {
        label: "Clé API",
      },
    },
  }),
  "pt-BR": words({
    label: "e-invoice.be",
    about: "Ponto de acesso na Bélgica",
    settings: {
      apiKey: {
        label: "Chave de API",
      },
    },
  }),
});
