/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  gateways: { mollie: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Mollie",
    about:
      "Customers pay on a page of Mollie, in any way that you switch on there. With kept payment methods, renewals are charged to the card, PayPal account or bank account of the first payment.",
    pay: "Pay online",
    settings: {
      keepMethods: {
        label: "Keep payment methods for renewals",
        hint: "The first payment of a customer leaves a mandate at Mollie, from which renewals are then charged automatically. Mollie then offers only the ways to pay that it can charge again, and checks a card that is added without paying with a payment of nothing.",
      },
      apiKey: {
        label: "API key",
        hint: "In the Mollie Dashboard under Developers › API keys. A test key, which begins with test_, makes payments that are only tried.",
      },
    },
  }),
  "zh-Hans": words({
    label: "Mollie",
    about:
      "客户在 Mollie 的页面上付款，可以使用您在那里启用的任何方式。保存付款方式后，续费将从首次付款所用的银行卡、PayPal 账户或银行账户扣款。",
    pay: "在线支付",
    settings: {
      keepMethods: {
        label: "保存付款方式用于续费",
        hint: "客户的首次付款会在 Mollie 留下一份授权，之后的续费将自动从中扣款。此时 Mollie 只提供可以再次扣款的付款方式，并以一笔零金额的付款验证未付款而添加的银行卡。",
      },
      apiKey: {
        label: "API 密钥",
        hint: "在 Mollie 控制台的 Developers › API keys 中。以 test_ 开头的测试密钥只会进行试用付款。",
      },
    },
  }),
  "zh-Hant": words({
    label: "Mollie",
    about:
      "客戶在 Mollie 的頁面上付款，可以使用您在那裡啟用的任何方式。儲存付款方式後，續約費用將從首次付款所用的信用卡、PayPal 帳戶或銀行帳戶扣款。",
    pay: "線上付款",
    settings: {
      keepMethods: {
        label: "儲存付款方式以供續約",
        hint: "客戶的首次付款會在 Mollie 留下一份授權，之後的續約費用將自動從中扣款。此時 Mollie 只提供可以再次扣款的付款方式，並以一筆零金額的付款驗證未付款而新增的信用卡。",
      },
      apiKey: {
        label: "API 金鑰",
        hint: "在 Mollie 控制台的 Developers › API keys 中。以 test_ 開頭的測試金鑰只會進行試用付款。",
      },
    },
  }),
  ja: words({
    label: "Mollie",
    about:
      "顧客は Mollie のページで、そこで有効にした方法で支払います。お支払い方法を保存する場合、更新料金は最初の支払いに使ったカード、PayPal アカウント、または銀行口座に請求されます。",
    pay: "オンラインで支払う",
    settings: {
      keepMethods: {
        label: "更新用にお支払い方法を保存する",
        hint: "顧客の最初の支払いで Mollie に委任が残り、以後の更新料金はそこから自動で請求されます。このとき Mollie は再び請求できる支払い方法だけを表示し、支払いなしで追加されたカードは 0 円の支払いで確認します。",
      },
      apiKey: {
        label: "API キー",
        hint: "Mollie ダッシュボードの Developers › API keys にあります。test_ で始まるテストキーでは、試しの支払いだけが行われます。",
      },
    },
  }),
  de: words({
    label: "Mollie",
    about:
      "Ihre Kundschaft bezahlt auf einer Seite von Mollie, auf jede Weise, die Sie dort einschalten. Mit gespeicherten Zahlungsmitteln werden Verlängerungen von der Karte, dem PayPal-Konto oder dem Bankkonto der ersten Zahlung abgebucht.",
    pay: "Online bezahlen",
    settings: {
      keepMethods: {
        label: "Zahlungsmittel für Verlängerungen hinterlegen",
        hint: "Die erste Zahlung hinterlässt ein Mandat bei Mollie, über das Verlängerungen danach automatisch abgebucht werden. Mollie bietet dann nur die Zahlungsarten an, die es erneut belasten kann, und prüft eine Karte, die ohne Zahlung hinzugefügt wird, mit einer Zahlung über null.",
      },
      apiKey: {
        label: "API-Schlüssel",
        hint: "Im Mollie-Dashboard unter Developers › API keys. Ein Testschlüssel, der mit test_ beginnt, führt Zahlungen nur zum Ausprobieren aus.",
      },
    },
  }),
  fr: words({
    label: "Mollie",
    about:
      "Les clients paient sur une page de Mollie, de toutes les façons que vous y activez. Avec les moyens de paiement conservés, les renouvellements sont prélevés sur la carte, le compte PayPal ou le compte bancaire du premier paiement.",
    pay: "Payer en ligne",
    settings: {
      keepMethods: {
        label: "Enregistrer les moyens de paiement pour les renouvellements",
        hint: "Le premier paiement d’un client laisse un mandat chez Mollie, sur lequel les renouvellements sont ensuite prélevés automatiquement. Mollie ne propose alors que les façons de payer qu’il peut débiter à nouveau, et vérifie une carte ajoutée sans paiement par un paiement de zéro.",
      },
      apiKey: {
        label: "Clé API",
        hint: "Dans le tableau de bord de Mollie, sous Developers › API keys. Une clé de test, qui commence par test_, ne fait que des paiements d’essai.",
      },
    },
  }),
  "pt-BR": words({
    label: "Mollie",
    about:
      "Os clientes pagam em uma página do Mollie, de qualquer forma que você ativar lá. Com formas de pagamento guardadas, as renovações são cobradas no cartão, na conta PayPal ou na conta bancária do primeiro pagamento.",
    pay: "Pagar online",
    settings: {
      keepMethods: {
        label: "Salvar formas de pagamento para renovações",
        hint: "O primeiro pagamento de um cliente deixa um mandato no Mollie, pelo qual as renovações passam a ser cobradas automaticamente. O Mollie então oferece só as formas de pagar que ele pode cobrar de novo, e verifica um cartão adicionado sem pagamento com um pagamento de zero.",
      },
      apiKey: {
        label: "Chave de API",
        hint: "No painel do Mollie, em Developers › API keys. Uma chave de teste, que começa com test_, faz pagamentos apenas de teste.",
      },
    },
  }),
});
