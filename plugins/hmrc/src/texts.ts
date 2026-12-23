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
    about: "VAT numbers of the United Kingdom (GB)",
    settings: {
      clientId: {
        label: "Client ID",
        hint: "Check a UK VAT number, 2.0",
      },
      sandbox: {
        label: "Test environment",
        hint: "test-api.service.hmrc.gov.uk",
      },
      clientSecret: { label: "Client secret" },
    },
  }),
  "zh-Hans": words({
    label: "HMRC",
    about: "英国（GB）的增值税号",
    settings: {
      clientId: {
        label: "客户端 ID",
      },
      sandbox: { label: "测试环境" },
      clientSecret: { label: "客户端密钥" },
    },
  }),
  "zh-Hant": words({
    label: "HMRC",
    about: "英國（GB）的增值稅號",
    settings: {
      clientId: {
        label: "用戶端 ID",
      },
      sandbox: { label: "測試環境" },
      clientSecret: { label: "用戶端密鑰" },
    },
  }),
  ja: words({
    label: "HMRC",
    about: "英国（GB）の VAT 番号",
    settings: {
      clientId: {
        label: "クライアント ID",
      },
      sandbox: {
        label: "テスト環境",
      },
      clientSecret: { label: "クライアントシークレット" },
    },
  }),
  de: words({
    label: "HMRC",
    about: "USt-IdNrn. des Vereinigten Königreichs (GB)",
    settings: {
      clientId: {
        label: "Client-ID",
      },
      sandbox: {
        label: "Testumgebung",
      },
      clientSecret: { label: "Client-Secret" },
    },
  }),
  fr: words({
    label: "HMRC",
    about: "Numéros de TVA du Royaume-Uni (GB)",
    settings: {
      clientId: {
        label: "Identifiant client",
      },
      sandbox: {
        label: "Environnement de test",
      },
      clientSecret: { label: "Secret client" },
    },
  }),
  "pt-BR": words({
    label: "HMRC",
    about: "Números de IVA do Reino Unido (GB)",
    settings: {
      clientId: {
        label: "ID do cliente da API",
      },
      sandbox: {
        label: "Ambiente de testes",
      },
      clientSecret: { label: "Segredo do cliente da API" },
    },
  }),
});
