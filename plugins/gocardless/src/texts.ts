/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  gateways: { gocardless: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "GoCardless",
    about: "Direct debit, renewals by the same mandate",
    pay: "Pay by direct debit",
    settings: {
      sandbox: {
        label: "Test environment",
        hint: "api-sandbox.gocardless.com",
      },
      accessToken: { label: "Access token", hint: "Read-write access" },
      webhookSecret: {
        label: "Webhook signing secret",
      },
    },
  }),
  "zh-Hans": words({
    label: "GoCardless",
    about: "直接扣款，续费使用同一授权",
    pay: "通过银行直接扣款付款",
    settings: {
      sandbox: { label: "测试环境" },
      accessToken: { label: "访问令牌" },
      webhookSecret: {
        label: "Webhook 签名密钥",
      },
    },
  }),
  "zh-Hant": words({
    label: "GoCardless",
    about: "直接扣款，續費使用同一授權",
    pay: "透過銀行直接扣款付款",
    settings: {
      sandbox: { label: "測試環境" },
      accessToken: { label: "存取權杖" },
      webhookSecret: {
        label: "Webhook 簽署密鑰",
      },
    },
  }),
  ja: words({
    label: "GoCardless",
    about: "口座振替、更新も同じ依頼書で",
    pay: "口座振替で支払う",
    settings: {
      sandbox: { label: "テスト環境" },
      accessToken: {
        label: "アクセストークン",
      },
      webhookSecret: {
        label: "Webhook の署名シークレット",
      },
    },
  }),
  de: words({
    label: "GoCardless",
    about: "Lastschrift, Verlängerungen mit demselben Mandat",
    pay: "Per Lastschrift bezahlen",
    settings: {
      sandbox: {
        label: "Testumgebung",
      },
      accessToken: { label: "Zugriffstoken" },
      webhookSecret: {
        label: "Signaturschlüssel des Webhooks",
      },
    },
  }),
  fr: words({
    label: "GoCardless",
    about: "Prélèvement, renouvellements par le même mandat",
    pay: "Payer par prélèvement",
    settings: {
      sandbox: {
        label: "Environnement de test",
      },
      accessToken: {
        label: "Jeton d’accès",
      },
      webhookSecret: {
        label: "Clé de signature du webhook",
      },
    },
  }),
  "pt-BR": words({
    label: "GoCardless",
    about: "Débito direto, renovações pela mesma autorização",
    pay: "Pagar por débito em conta",
    settings: {
      sandbox: { label: "Ambiente de testes" },
      accessToken: {
        label: "Token de acesso",
      },
      webhookSecret: {
        label: "Chave de assinatura do webhook",
      },
    },
  }),
});
