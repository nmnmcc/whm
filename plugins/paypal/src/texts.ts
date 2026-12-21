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
    about: "Customers pay on a page of PayPal.",
    pay: "Pay with PayPal",
    settings: {
      clientId: {
        label: "Client ID",
        hint: "In the PayPal Developer Dashboard under Apps & Credentials, together with the secret.",
      },
      webhookId: {
        label: "Webhook ID",
        hint: "Create a webhook in the same app with the address and the events from above. Then copy its ID.",
      },
      sandbox: { label: "Test environment" },
      keepMethods: {
        label: "Keep payment methods for renewals",
        hint: "PayPal accounts that customers approve are kept at PayPal, and their renewals are then charged automatically. PayPal has to allow the app to save payment methods.",
      },
      secret: { label: "Secret" },
    },
  }),
  "zh-Hans": words({
    label: "PayPal",
    about: "客户在 PayPal 的页面上付款。",
    pay: "使用 PayPal 付款",
    settings: {
      clientId: { label: "客户端 ID", hint: "位于 PayPal Developer Dashboard 的 Apps & Credentials，与密钥在一起。" },
      webhookId: { label: "Webhook ID", hint: "请在同一应用中用上方的地址和事件创建 Webhook，然后复制其 ID。" },
      sandbox: { label: "测试环境" },
      keepMethods: {
        label: "保存付款方式用于续费",
        hint: "客户授权的 PayPal 账户保存在 PayPal，续费随后会自动扣款。PayPal 须允许该应用保存付款方式。",
      },
      secret: { label: "密钥" },
    },
  }),
  "zh-Hant": words({
    label: "PayPal",
    about: "客戶在 PayPal 的頁面上付款。",
    pay: "使用 PayPal 付款",
    settings: {
      clientId: { label: "用戶端 ID", hint: "位於 PayPal Developer Dashboard 的 Apps & Credentials，與密鑰在一起。" },
      webhookId: { label: "Webhook ID", hint: "請在同一應用程式中用上方的位址和事件建立 Webhook，然後複製其 ID。" },
      sandbox: { label: "測試環境" },
      keepMethods: {
        label: "儲存付款方式以供續約",
        hint: "客戶授權的 PayPal 帳戶保存在 PayPal，續約隨後會自動扣款。PayPal 須允許該應用程式儲存付款方式。",
      },
      secret: { label: "密鑰" },
    },
  }),
  ja: words({
    label: "PayPal",
    about: "顧客は PayPal のページで支払います。",
    pay: "PayPal で支払う",
    settings: {
      clientId: {
        label: "クライアント ID",
        hint: "PayPal Developer Dashboard の Apps & Credentials に、シークレットとともに表示されます。",
      },
      webhookId: {
        label: "Webhook ID",
        hint: "同じアプリで、上のアドレスとイベントを指定して Webhook を作成し、その ID をコピーしてください。",
      },
      sandbox: { label: "テスト環境" },
      keepMethods: {
        label: "更新用にお支払い方法を保存する",
        hint: "顧客が承認した PayPal アカウントは PayPal に保管され、更新の請求は自動で引き落とされます。PayPal がアプリにお支払い方法の保存を許可している必要があります。",
      },
      secret: { label: "シークレット" },
    },
  }),
  de: words({
    label: "PayPal",
    about: "Bezahlt wird auf einer Seite von PayPal.",
    pay: "Mit PayPal bezahlen",
    settings: {
      clientId: {
        label: "Client-ID",
        hint: "Im PayPal Developer Dashboard unter Apps & Credentials, zusammen mit dem Secret.",
      },
      webhookId: {
        label: "Webhook-ID",
        hint: "Legen Sie in derselben App einen Webhook mit der Adresse und den Ereignissen von oben an. Kopieren Sie dann seine ID.",
      },
      sandbox: { label: "Testumgebung" },
      keepMethods: {
        label: "Zahlungsmittel für Verlängerungen hinterlegen",
        hint: "PayPal-Konten, die Kunden freigeben, werden bei PayPal aufbewahrt, und ihre Verlängerungen werden dann automatisch belastet. PayPal muss der App erlauben, Zahlungsmittel zu speichern.",
      },
      secret: { label: "Secret" },
    },
  }),
  fr: words({
    label: "PayPal",
    about: "Les clients paient sur une page de PayPal.",
    pay: "Payer avec PayPal",
    settings: {
      clientId: {
        label: "Identifiant client",
        hint: "Dans le PayPal Developer Dashboard, sous Apps & Credentials, avec le secret.",
      },
      webhookId: {
        label: "Identifiant du webhook",
        hint: "Créez un webhook dans la même application avec l’adresse et les événements ci-dessus. Copiez ensuite son identifiant.",
      },
      sandbox: { label: "Environnement de test" },
      keepMethods: {
        label: "Enregistrer les moyens de paiement pour les renouvellements",
        hint: "Les comptes PayPal que les clients autorisent sont conservés chez PayPal, et leurs renouvellements sont alors débités automatiquement. PayPal doit permettre à l’application d’enregistrer des moyens de paiement.",
      },
      secret: { label: "Secret" },
    },
  }),
  "pt-BR": words({
    label: "PayPal",
    about: "Os clientes pagam em uma página do PayPal.",
    pay: "Pagar com PayPal",
    settings: {
      clientId: {
        label: "ID do cliente da API",
        hint: "No PayPal Developer Dashboard, em Apps & Credentials, junto com o segredo.",
      },
      webhookId: {
        label: "ID do webhook",
        hint: "Crie um webhook no mesmo aplicativo com o endereço e os eventos acima. Depois, copie o ID dele.",
      },
      sandbox: { label: "Ambiente de testes" },
      keepMethods: {
        label: "Salvar formas de pagamento para renovações",
        hint: "As contas PayPal que os clientes autorizam ficam guardadas no PayPal, e as renovações delas passam a ser cobradas automaticamente. O PayPal precisa permitir que o app salve formas de pagamento.",
      },
      secret: { label: "Segredo" },
    },
  }),
});
