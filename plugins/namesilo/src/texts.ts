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
    about: "You need an API key there.",
    settings: {
      sandbox: { label: "Test environment", hint: "Uses ote.namesilo.com, which requires a separate API key." },
      apiKey: {
        label: "API key",
        hint: "In your NameSilo account under API Manager. Restrict the key to the IP address of this server.",
      },
    },
  }),
  "zh-Hans": words({
    label: "NameSilo",
    about: "您需要那里的 API 密钥。",
    settings: {
      sandbox: { label: "测试环境", hint: "使用 ote.namesilo.com，需要单独的 API 密钥。" },
      apiKey: {
        label: "API 密钥",
        hint: "在 NameSilo 账户的 API Manager 中生成。请将密钥限制为仅供本服务器的 IP 地址使用。",
      },
    },
  }),
  "zh-Hant": words({
    label: "NameSilo",
    about: "您需要那裡的 API 金鑰。",
    settings: {
      sandbox: { label: "測試環境", hint: "使用 ote.namesilo.com，需要另一組 API 金鑰。" },
      apiKey: {
        label: "API 金鑰",
        hint: "在 NameSilo 帳戶的 API Manager 中產生。請將金鑰限制為只供此伺服器的 IP 位址使用。",
      },
    },
  }),
  ja: words({
    label: "NameSilo",
    about: "API キーが必要です。",
    settings: {
      sandbox: { label: "テスト環境", hint: "ote.namesilo.com を使います。別の API キーが必要です。" },
      apiKey: {
        label: "API キー",
        hint: "NameSilo のアカウントの API Manager で作成します。キーの利用をこのサーバーの IP アドレスに限定してください。",
      },
    },
  }),
  de: words({
    label: "NameSilo",
    about: "Sie brauchen dort einen API-Schlüssel.",
    settings: {
      sandbox: {
        label: "Testumgebung",
        hint: "Verwendet ote.namesilo.com, wofür ein eigener API-Schlüssel nötig ist.",
      },
      apiKey: {
        label: "API-Schlüssel",
        hint: "In Ihrem NameSilo-Konto unter API Manager. Beschränken Sie den Schlüssel auf die IP-Adresse dieses Servers.",
      },
    },
  }),
  fr: words({
    label: "NameSilo",
    about: "Il vous faut une clé API.",
    settings: {
      sandbox: {
        label: "Environnement de test",
        hint: "Utilise ote.namesilo.com, qui nécessite une clé API distincte.",
      },
      apiKey: {
        label: "Clé API",
        hint: "Dans votre compte NameSilo, sous API Manager. Limitez la clé à l’adresse IP de ce serveur.",
      },
    },
  }),
  "pt-BR": words({
    label: "NameSilo",
    about: "Você precisa de uma chave de API.",
    settings: {
      sandbox: { label: "Ambiente de testes", hint: "Usa ote.namesilo.com, que exige uma chave de API separada." },
      apiKey: {
        label: "Chave de API",
        hint: "Na sua conta da NameSilo, em API Manager. Restrinja a chave ao endereço IP deste servidor.",
      },
    },
  }),
});
