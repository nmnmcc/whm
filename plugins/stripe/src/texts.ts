/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  gateways: { stripe: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Stripe",
    about: "Cards and other payment methods, renewals from the saved card",
    pay: "Pay by card or bank account",
    settings: {
      keepMethods: {
        label: "Keep payment methods for renewals",
      },
      publishableKey: {
        label: "Publishable key",
        hint: "pk_…",
      },
      secretKey: {
        label: "Secret key",
        hint: "Developers › API keys, sk_… / rk_…",
      },
      webhookSecret: {
        label: "Webhook signing secret",
        hint: "whsec_…",
      },
    },
  }),
  "zh-Hans": words({
    label: "Stripe",
    about: "银行卡及其他付款方式，续费从已保存的卡扣款",
    pay: "使用银行卡或银行账户付款",
    settings: {
      keepMethods: {
        label: "保存付款方式用于续费",
      },
      publishableKey: {
        label: "可发布密钥",
      },
      secretKey: { label: "私密密钥" },
      webhookSecret: {
        label: "Webhook 签名密钥",
      },
    },
  }),
  "zh-Hant": words({
    label: "Stripe",
    about: "銀行卡及其他付款方式，續費從已儲存的卡扣款",
    pay: "使用卡片或銀行帳戶付款",
    settings: {
      keepMethods: {
        label: "儲存付款方式以供續約",
      },
      publishableKey: {
        label: "可發布金鑰",
      },
      secretKey: { label: "私密金鑰" },
      webhookSecret: {
        label: "Webhook 簽署密鑰",
      },
    },
  }),
  ja: words({
    label: "Stripe",
    about: "カードなどの支払い方法、更新は保存済みのカードから",
    pay: "カードまたは銀行口座で支払う",
    settings: {
      keepMethods: {
        label: "更新用にお支払い方法を保存する",
      },
      publishableKey: {
        label: "公開可能キー",
      },
      secretKey: {
        label: "シークレットキー",
      },
      webhookSecret: {
        label: "Webhook の署名シークレット",
      },
    },
  }),
  de: words({
    label: "Stripe",
    about: "Karten und weitere Zahlungsarten, Verlängerungen über die gespeicherte Karte",
    pay: "Mit Karte oder Bankkonto bezahlen",
    settings: {
      keepMethods: {
        label: "Zahlungsmittel für Verlängerungen hinterlegen",
      },
      publishableKey: {
        label: "Veröffentlichbarer Schlüssel",
      },
      secretKey: {
        label: "Geheimer Schlüssel",
      },
      webhookSecret: {
        label: "Signaturschlüssel des Webhooks",
      },
    },
  }),
  fr: words({
    label: "Stripe",
    about: "Cartes et autres moyens de paiement, renouvellements sur la carte enregistrée",
    pay: "Payer par carte ou compte bancaire",
    settings: {
      keepMethods: {
        label: "Enregistrer les moyens de paiement pour les renouvellements",
      },
      publishableKey: {
        label: "Clé publiable",
      },
      secretKey: {
        label: "Clé secrète",
      },
      webhookSecret: {
        label: "Clé de signature du webhook",
      },
    },
  }),
  "pt-BR": words({
    label: "Stripe",
    about: "Cartões e outras formas de pagamento, renovações no cartão salvo",
    pay: "Pagar com cartão ou conta bancária",
    settings: {
      keepMethods: {
        label: "Salvar formas de pagamento para renovações",
      },
      publishableKey: {
        label: "Chave publicável",
      },
      secretKey: {
        label: "Chave secreta",
      },
      webhookSecret: {
        label: "Chave de assinatura do webhook",
      },
    },
  }),
});
