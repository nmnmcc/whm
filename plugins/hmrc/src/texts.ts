/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  authorities: { hmrc: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "HMRC",
    about:
      "Knows the numbers of the United Kingdom, which begin with GB. You have to register your installation there as an application.",
    settings: {
      clientId: {
        label: "Client ID",
        hint: "In the HMRC Developer Hub at your application, with the secret. It needs the API “Check a UK VAT number”, version 2.",
      },
      sandbox: {
        label: "Test environment",
        hint: "Uses test-api.service.hmrc.gov.uk, which only knows invented numbers.",
      },
      clientSecret: { label: "Client secret" },
    },
  }),
  "zh-Hans": words({
    label: "HMRC",
    about: "掌握以 GB 开头的英国税号。您需要在那里将您的系统注册为应用。",
    settings: {
      clientId: {
        label: "客户端 ID",
        hint: "位于 HMRC Developer Hub 中您的应用，与密钥在一起。该应用需要“Check a UK VAT number”API 第 2 版。",
      },
      sandbox: { label: "测试环境", hint: "使用 test-api.service.hmrc.gov.uk，其中只有虚构的税号。" },
      clientSecret: { label: "客户端密钥" },
    },
  }),
  "zh-Hant": words({
    label: "HMRC",
    about: "掌握以 GB 開頭的英國稅號。您需要在那裡將您的系統註冊為應用程式。",
    settings: {
      clientId: {
        label: "用戶端 ID",
        hint: "位於 HMRC Developer Hub 中您的應用程式，與密鑰在一起。該應用程式需要「Check a UK VAT number」API 第 2 版。",
      },
      sandbox: { label: "測試環境", hint: "使用 test-api.service.hmrc.gov.uk，其中只有虛構的稅號。" },
      clientSecret: { label: "用戶端密鑰" },
    },
  }),
  ja: words({
    label: "HMRC",
    about: "GB で始まる英国の番号を扱います。wsctl をアプリケーションとして登録する必要があります。",
    settings: {
      clientId: {
        label: "クライアント ID",
        hint: "HMRC Developer Hub のアプリケーションに、シークレットとともに表示されます。API「Check a UK VAT number」のバージョン 2 が必要です。",
      },
      sandbox: {
        label: "テスト環境",
        hint: "test-api.service.hmrc.gov.uk を使います。架空の番号しか登録されていません。",
      },
      clientSecret: { label: "クライアントシークレット" },
    },
  }),
  de: words({
    label: "HMRC",
    about:
      "Kennt die Nummern des Vereinigten Königreichs, die mit GB beginnen. Sie müssen Ihre Installation dort als Anwendung registrieren.",
    settings: {
      clientId: {
        label: "Client-ID",
        hint: "Im Developer Hub von HMRC bei Ihrer Anwendung, zusammen mit dem Secret. Sie braucht die API „Check a UK VAT number“, Version 2.",
      },
      sandbox: {
        label: "Testumgebung",
        hint: "Verwendet test-api.service.hmrc.gov.uk, das nur erfundene Nummern kennt.",
      },
      clientSecret: { label: "Client-Secret" },
    },
  }),
  fr: words({
    label: "HMRC",
    about:
      "Connaît les numéros du Royaume-Uni, qui commencent par GB. Vous devez y déclarer votre installation comme application.",
    settings: {
      clientId: {
        label: "Identifiant client",
        hint: "Dans le Developer Hub de HMRC, dans votre application, avec le secret. Elle a besoin de l’API « Check a UK VAT number », version 2.",
      },
      sandbox: {
        label: "Environnement de test",
        hint: "Utilise test-api.service.hmrc.gov.uk, qui ne connaît que des numéros fictifs.",
      },
      clientSecret: { label: "Secret client" },
    },
  }),
  "pt-BR": words({
    label: "HMRC",
    about:
      "Conhece os números do Reino Unido, que começam com GB. É preciso registrar sua instalação lá como aplicativo.",
    settings: {
      clientId: {
        label: "ID do cliente da API",
        hint: "No Developer Hub do HMRC, no seu aplicativo, junto com o segredo. Ele precisa da API “Check a UK VAT number”, versão 2.",
      },
      sandbox: {
        label: "Ambiente de testes",
        hint: "Usa test-api.service.hmrc.gov.uk, que só conhece números fictícios.",
      },
      clientSecret: { label: "Segredo do cliente da API" },
    },
  }),
});
