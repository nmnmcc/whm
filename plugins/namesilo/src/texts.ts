/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  registrars: { namesilo: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "NameSilo",
    about: "API key",
    settings: {
      sandbox: { label: "Test environment", hint: "ote.namesilo.com" },
      apiKey: {
        label: "API key",
        hint: "API Manager",
      },
    },
  }),
  "zh-Hans": words({
    label: "NameSilo",
    about: "API 密钥",
    settings: {
      sandbox: { label: "测试环境" },
      apiKey: {
        label: "API 密钥",
      },
    },
  }),
  "zh-Hant": words({
    label: "NameSilo",
    about: "API 金鑰",
    settings: {
      sandbox: { label: "測試環境" },
      apiKey: {
        label: "API 金鑰",
      },
    },
  }),
  ja: words({
    label: "NameSilo",
    about: "API キー",
    settings: {
      sandbox: { label: "テスト環境" },
      apiKey: {
        label: "API キー",
      },
    },
  }),
  de: words({
    label: "NameSilo",
    about: "API-Schlüssel",
    settings: {
      sandbox: {
        label: "Testumgebung",
      },
      apiKey: {
        label: "API-Schlüssel",
      },
    },
  }),
  fr: words({
    label: "NameSilo",
    about: "Clé API",
    settings: {
      sandbox: {
        label: "Environnement de test",
      },
      apiKey: {
        label: "Clé API",
      },
    },
  }),
  "pt-BR": words({
    label: "NameSilo",
    about: "Chave de API",
    settings: {
      sandbox: { label: "Ambiente de testes" },
      apiKey: {
        label: "Chave de API",
      },
    },
  }),
});
