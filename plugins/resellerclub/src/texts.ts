/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  registrars: { resellerclub: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "ResellerClub",
    about: "Reseller account, API key",
    settings: {
      resellerId: { label: "Reseller ID" },
      customerId: {
        label: "Customer ID",
        hint: "For all domains",
      },
      sandbox: { label: "Test environment", hint: "test.httpapi.com" },
      apiKey: {
        label: "API key",
        hint: "Settings › API",
      },
    },
  }),
  "zh-Hans": words({
    label: "ResellerClub",
    about: "经销商账户、API 密钥",
    settings: {
      resellerId: { label: "代理商 ID" },
      customerId: { label: "客户 ID", hint: "用于所有域名" },
      sandbox: { label: "测试环境" },
      apiKey: {
        label: "API 密钥",
      },
    },
  }),
  "zh-Hant": words({
    label: "ResellerClub",
    about: "經銷商帳戶、API 金鑰",
    settings: {
      resellerId: { label: "經銷商 ID" },
      customerId: { label: "客戶 ID", hint: "用於所有網域" },
      sandbox: { label: "測試環境" },
      apiKey: {
        label: "API 金鑰",
      },
    },
  }),
  ja: words({
    label: "ResellerClub",
    about: "リセラーアカウント、API キー",
    settings: {
      resellerId: { label: "リセラー ID" },
      customerId: { label: "顧客 ID", hint: "すべてのドメイン用" },
      sandbox: { label: "テスト環境" },
      apiKey: {
        label: "API キー",
      },
    },
  }),
  de: words({
    label: "ResellerClub",
    about: "Reseller-Konto, API-Schlüssel",
    settings: {
      resellerId: { label: "Reseller-ID" },
      customerId: {
        label: "Kundennummer",
        hint: "Für alle Domains",
      },
      sandbox: { label: "Testumgebung" },
      apiKey: {
        label: "API-Schlüssel",
      },
    },
  }),
  fr: words({
    label: "ResellerClub",
    about: "Compte de revendeur, clé API",
    settings: {
      resellerId: { label: "Numéro de revendeur" },
      customerId: {
        label: "Numéro de client",
        hint: "Pour tous les domaines",
      },
      sandbox: {
        label: "Environnement de test",
      },
      apiKey: {
        label: "Clé API",
      },
    },
  }),
  "pt-BR": words({
    label: "ResellerClub",
    about: "Conta de revendedor, chave de API",
    settings: {
      resellerId: { label: "ID de revenda" },
      customerId: {
        label: "ID do cliente",
        hint: "Para todos os domínios",
      },
      sandbox: { label: "Ambiente de testes" },
      apiKey: {
        label: "Chave de API",
      },
    },
  }),
});
