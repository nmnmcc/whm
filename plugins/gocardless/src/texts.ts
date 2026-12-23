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
        hint: "Uses api-sandbox.gocardless.com, which requires a separate account.",
      },
      accessToken: { label: "Access token", hint: "An access token of GoCardless with read and write access." },
      webhookSecret: {
        label: "Webhook signing secret",
        hint: "Create a webhook endpoint at GoCardless with the address from above. Then copy its secret.",
      },
    },
  }),
  "zh-Hans": words({
    label: "GoCardless",
    about: "直接扣款，续费使用同一授权",
    pay: "通过银行直接扣款付款",
    settings: {
      sandbox: { label: "测试环境", hint: "使用 api-sandbox.gocardless.com，需要单独的账户。" },
      accessToken: { label: "访问令牌", hint: "具有读写权限的 GoCardless 访问令牌。" },
      webhookSecret: {
        label: "Webhook 签名密钥",
        hint: "在 GoCardless 使用上方的地址创建 Webhook 端点，然后复制其密钥。",
      },
    },
  }),
  "zh-Hant": words({
    label: "GoCardless",
    about: "直接扣款，續費使用同一授權",
    pay: "透過銀行直接扣款付款",
    settings: {
      sandbox: { label: "測試環境", hint: "使用 api-sandbox.gocardless.com，需要另外的帳戶。" },
      accessToken: { label: "存取權杖", hint: "具有讀寫權限的 GoCardless 存取權杖。" },
      webhookSecret: {
        label: "Webhook 簽署密鑰",
        hint: "在 GoCardless 使用上方的位址建立 Webhook 端點，然後複製其密鑰。",
      },
    },
  }),
  ja: words({
    label: "GoCardless",
    about: "口座振替、更新も同じ依頼書で",
    pay: "口座振替で支払う",
    settings: {
      sandbox: { label: "テスト環境", hint: "api-sandbox.gocardless.com を使います。別のアカウントが必要です。" },
      accessToken: {
        label: "アクセストークン",
        hint: "読み取りと書き込みの権限を持つ GoCardless のアクセストークンです。",
      },
      webhookSecret: {
        label: "Webhook の署名シークレット",
        hint: "GoCardless で上記のアドレスを使って Webhook のエンドポイントを作成し、そのシークレットをコピーしてください。",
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
        hint: "Verwendet api-sandbox.gocardless.com, wofür ein eigenes Konto nötig ist.",
      },
      accessToken: { label: "Zugriffstoken", hint: "Ein Zugriffstoken von GoCardless mit Lese- und Schreibzugriff." },
      webhookSecret: {
        label: "Signaturschlüssel des Webhooks",
        hint: "Legen Sie bei GoCardless einen Webhook-Endpunkt mit der Adresse von oben an. Kopieren Sie dann sein Secret.",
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
        hint: "Utilise api-sandbox.gocardless.com, qui demande un compte distinct.",
      },
      accessToken: {
        label: "Jeton d’accès",
        hint: "Un jeton d’accès de GoCardless avec accès en lecture et en écriture.",
      },
      webhookSecret: {
        label: "Clé de signature du webhook",
        hint: "Créez chez GoCardless un endpoint de webhook avec l’adresse ci-dessus. Copiez ensuite son secret.",
      },
    },
  }),
  "pt-BR": words({
    label: "GoCardless",
    about: "Débito direto, renovações pela mesma autorização",
    pay: "Pagar por débito em conta",
    settings: {
      sandbox: { label: "Ambiente de testes", hint: "Usa api-sandbox.gocardless.com, que exige uma conta separada." },
      accessToken: {
        label: "Token de acesso",
        hint: "Um token de acesso da GoCardless com permissão de leitura e escrita.",
      },
      webhookSecret: {
        label: "Chave de assinatura do webhook",
        hint: "Crie na GoCardless um endpoint de webhook com o endereço acima. Depois, copie o segredo dele.",
      },
    },
  }),
});
