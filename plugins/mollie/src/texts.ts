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
    about: "Cards and other payment methods, renewals from the saved one",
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
    about: "银行卡及其他付款方式，续费从已保存的付款方式扣款",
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
    about: "銀行卡及其他付款方式，續費從已儲存的付款方式扣款",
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
    about: "カードなどの支払い方法、更新は保存済みの支払い方法から",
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
    about: "Karten und weitere Zahlungsarten, Verlängerungen über die gespeicherte Zahlungsart",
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
    about: "Cartes et autres moyens de paiement, renouvellements sur le moyen enregistré",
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
    about: "Cartões e outras formas de pagamento, renovações na forma salva",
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
