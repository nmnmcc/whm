/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  gateways: { paypal: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "PayPal",
    about: "PayPal account",
    pay: "Pay with PayPal",
    settings: {
      clientId: {
        label: "Client ID",
        hint: "Apps & Credentials",
      },
      webhookId: {
        label: "Webhook ID",
        hint: "Apps & Credentials › Webhooks",
      },
      sandbox: { label: "Test environment" },
      keepMethods: {
        label: "Keep payment methods for renewals",
        hint: "Requires Vault at PayPal",
      },
      secret: { label: "Secret" },
    },
  }),
  "zh-Hans": words({
    label: "PayPal",
    about: "PayPal 账户",
    pay: "使用 PayPal 付款",
    settings: {
      clientId: { label: "客户端 ID" },
      webhookId: { label: "Webhook ID" },
      sandbox: { label: "测试环境" },
      keepMethods: {
        label: "保存付款方式用于续费",
        hint: "需要在 PayPal 开通 Vault",
      },
      secret: { label: "密钥" },
    },
  }),
  "zh-Hant": words({
    label: "PayPal",
    about: "PayPal 帳戶",
    pay: "使用 PayPal 付款",
    settings: {
      clientId: { label: "用戶端 ID" },
      webhookId: { label: "Webhook ID" },
      sandbox: { label: "測試環境" },
      keepMethods: {
        label: "儲存付款方式以供續約",
        hint: "需要在 PayPal 開通 Vault",
      },
      secret: { label: "密鑰" },
    },
  }),
  ja: words({
    label: "PayPal",
    about: "PayPal アカウント",
    pay: "PayPal で支払う",
    settings: {
      clientId: {
        label: "クライアント ID",
      },
      webhookId: {
        label: "Webhook ID",
      },
      sandbox: { label: "テスト環境" },
      keepMethods: {
        label: "更新用にお支払い方法を保存する",
        hint: "PayPal の Vault が必要",
      },
      secret: { label: "シークレット" },
    },
  }),
  de: words({
    label: "PayPal",
    about: "PayPal-Konto",
    pay: "Mit PayPal bezahlen",
    settings: {
      clientId: {
        label: "Client-ID",
      },
      webhookId: {
        label: "Webhook-ID",
      },
      sandbox: { label: "Testumgebung" },
      keepMethods: {
        label: "Zahlungsmittel für Verlängerungen hinterlegen",
        hint: "Setzt Vault bei PayPal voraus",
      },
      secret: { label: "Secret" },
    },
  }),
  fr: words({
    label: "PayPal",
    about: "Compte PayPal",
    pay: "Payer avec PayPal",
    settings: {
      clientId: {
        label: "Identifiant client",
      },
      webhookId: {
        label: "Identifiant du webhook",
      },
      sandbox: { label: "Environnement de test" },
      keepMethods: {
        label: "Enregistrer les moyens de paiement pour les renouvellements",
        hint: "Nécessite Vault chez PayPal",
      },
      secret: { label: "Secret" },
    },
  }),
  "pt-BR": words({
    label: "PayPal",
    about: "Conta do PayPal",
    pay: "Pagar com PayPal",
    settings: {
      clientId: {
        label: "ID do cliente da API",
      },
      webhookId: {
        label: "ID do webhook",
      },
      sandbox: { label: "Ambiente de testes" },
      keepMethods: {
        label: "Salvar formas de pagamento para renovações",
        hint: "Requer Vault no PayPal",
      },
      secret: { label: "Segredo" },
    },
  }),
});
