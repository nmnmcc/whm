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
    about:
      "Customers pay on a page of Stripe, by card or in any other way that you switch on there. Renewals can be charged to a saved card.",
    pay: "Pay by card or bank account",
    settings: {
      keepMethods: {
        label: "Keep payment methods for renewals",
        hint: "Cards and bank accounts that customers pay with are kept at Stripe, and their renewals are then charged automatically.",
      },
      publishableKey: {
        label: "Publishable key",
        hint: "Next to the secret key, beginning with pk_. With it, customers pay in a form of Stripe on your pages, with whatever Stripe offers for the amount and their country. Without it, they pay on a page of Stripe.",
      },
      secretKey: {
        label: "Secret key",
        hint: "In the Stripe Dashboard under Developers > API keys. It begins with sk_ or rk_.",
      },
      webhookSecret: {
        label: "Webhook signing secret",
        hint: "Create a webhook endpoint in the Stripe Dashboard with the address and the events from above. Then copy its signing secret, which begins with whsec_.",
      },
    },
  }),
  "zh-Hans": words({
    label: "Stripe",
    about: "客户在 Stripe 的页面上用银行卡或您在那里启用的其他方式付款。续费可以从已保存的卡扣款。",
    pay: "使用银行卡或银行账户付款",
    settings: {
      keepMethods: {
        label: "保存付款方式用于续费",
        hint: "客户付款所用的银行卡和银行账户保存在 Stripe，之后的续费会自动扣款。",
      },
      publishableKey: {
        label: "可发布密钥",
        hint: "位于私密密钥旁边，以 pk_ 开头。填写后，客户在您页面上的 Stripe 表单中付款，可使用 Stripe 根据金额和所在国家提供的所有方式；不填写则在 Stripe 的页面上付款。",
      },
      secretKey: { label: "私密密钥", hint: "位于 Stripe Dashboard 的 Developers > API keys，以 sk_ 或 rk_ 开头。" },
      webhookSecret: {
        label: "Webhook 签名密钥",
        hint: "请在 Stripe Dashboard 中用上方的地址和事件创建 Webhook 端点，然后复制以 whsec_ 开头的签名密钥。",
      },
    },
  }),
  "zh-Hant": words({
    label: "Stripe",
    about: "客戶在 Stripe 的頁面上以卡片或您在那裡啟用的其他方式付款。續約可以向已儲存的卡片扣款。",
    pay: "使用卡片或銀行帳戶付款",
    settings: {
      keepMethods: {
        label: "儲存付款方式以供續約",
        hint: "客戶付款所用的卡片與銀行帳戶會儲存在 Stripe，之後的續約會自動扣款。",
      },
      publishableKey: {
        label: "可發布金鑰",
        hint: "位於私密金鑰旁邊，以 pk_ 開頭。填寫後，客戶會在您頁面上的 Stripe 表單中付款，可使用 Stripe 依金額與所在國家提供的所有方式；未填寫則在 Stripe 的頁面上付款。",
      },
      secretKey: { label: "私密金鑰", hint: "位於 Stripe Dashboard 的 Developers > API keys，以 sk_ 或 rk_ 開頭。" },
      webhookSecret: {
        label: "Webhook 簽署密鑰",
        hint: "請在 Stripe Dashboard 中用上方的位址和事件建立 Webhook 端點，然後複製以 whsec_ 開頭的簽署密鑰。",
      },
    },
  }),
  ja: words({
    label: "Stripe",
    about: "顧客は Stripe のページで、カードやそこで有効にした方法で支払います。更新は登録済みのカードで決済できます。",
    pay: "カードまたは銀行口座で支払う",
    settings: {
      keepMethods: {
        label: "更新用にお支払い方法を保存する",
        hint: "顧客が支払いに使ったカードや銀行口座を Stripe に保存し、以後の更新を自動で決済します。",
      },
      publishableKey: {
        label: "公開可能キー",
        hint: "シークレットキーの隣にあり、pk_ で始まります。設定すると、顧客はこのサイトのページ上の Stripe のフォームで支払い、金額と国に応じて Stripe が提供する方法を選べます。設定しない場合は Stripe のページで支払います。",
      },
      secretKey: {
        label: "シークレットキー",
        hint: "Stripe ダッシュボードの Developers > API keys にあります。sk_ または rk_ で始まります。",
      },
      webhookSecret: {
        label: "Webhook の署名シークレット",
        hint: "Stripe ダッシュボードで、上のアドレスとイベントを指定して Webhook エンドポイントを作成し、whsec_ で始まる署名シークレットをコピーしてください。",
      },
    },
  }),
  de: words({
    label: "Stripe",
    about:
      "Bezahlt wird auf einer Seite von Stripe, mit Karte oder allem, was Sie dort einschalten. Verlängerungen können von einer hinterlegten Karte abgebucht werden.",
    pay: "Mit Karte oder Bankkonto bezahlen",
    settings: {
      keepMethods: {
        label: "Zahlungsmittel für Verlängerungen hinterlegen",
        hint: "Karten und Bankkonten, mit denen die Kundschaft bezahlt, werden bei Stripe hinterlegt. Verlängerungen werden dann automatisch abgebucht.",
      },
      publishableKey: {
        label: "Veröffentlichbarer Schlüssel",
        hint: "Neben dem geheimen Schlüssel, beginnt mit pk_. Damit bezahlt die Kundschaft in einem Formular von Stripe auf Ihren Seiten, mit allem, was Stripe für den Betrag und das jeweilige Land anbietet. Ohne ihn wird auf einer Seite von Stripe bezahlt.",
      },
      secretKey: {
        label: "Geheimer Schlüssel",
        hint: "Im Stripe-Dashboard unter Developers > API keys. Er beginnt mit sk_ oder rk_.",
      },
      webhookSecret: {
        label: "Signaturschlüssel des Webhooks",
        hint: "Legen Sie im Stripe-Dashboard einen Webhook-Endpunkt mit der Adresse und den Ereignissen von oben an. Kopieren Sie dann seinen Signaturschlüssel, der mit whsec_ beginnt.",
      },
    },
  }),
  fr: words({
    label: "Stripe",
    about:
      "Les clients paient sur une page de Stripe, par carte ou par tout autre moyen que vous y activez. Les renouvellements peuvent être débités d’une carte enregistrée.",
    pay: "Payer par carte ou compte bancaire",
    settings: {
      keepMethods: {
        label: "Enregistrer les moyens de paiement pour les renouvellements",
        hint: "Les cartes et les comptes bancaires avec lesquels les clients paient sont enregistrés chez Stripe ; leurs renouvellements sont alors débités automatiquement.",
      },
      publishableKey: {
        label: "Clé publiable",
        hint: "À côté de la clé secrète, elle commence par pk_. Avec elle, les clients paient dans un formulaire de Stripe sur vos pages, avec tout ce que Stripe propose pour le montant et leur pays. Sans elle, ils paient sur une page de Stripe.",
      },
      secretKey: {
        label: "Clé secrète",
        hint: "Dans le tableau de bord Stripe, sous Developers > API keys. Elle commence par sk_ ou rk_.",
      },
      webhookSecret: {
        label: "Clé de signature du webhook",
        hint: "Créez un point de terminaison de webhook dans le tableau de bord Stripe avec l’adresse et les événements ci-dessus. Copiez ensuite sa clé de signature, qui commence par whsec_.",
      },
    },
  }),
  "pt-BR": words({
    label: "Stripe",
    about:
      "Os clientes pagam em uma página da Stripe, com cartão ou qualquer outro meio que você ative lá. Renovações podem ser cobradas em um cartão salvo.",
    pay: "Pagar com cartão ou conta bancária",
    settings: {
      keepMethods: {
        label: "Salvar formas de pagamento para renovações",
        hint: "Os cartões e as contas bancárias com que os clientes pagam ficam salvos na Stripe, e as renovações passam a ser cobradas automaticamente.",
      },
      publishableKey: {
        label: "Chave publicável",
        hint: "Ao lado da chave secreta, começa com pk_. Com ela, os clientes pagam em um formulário da Stripe nas suas páginas, com tudo o que a Stripe oferece para o valor e o país deles. Sem ela, pagam em uma página da Stripe.",
      },
      secretKey: {
        label: "Chave secreta",
        hint: "No painel da Stripe, em Developers > API keys. Começa com sk_ ou rk_.",
      },
      webhookSecret: {
        label: "Chave de assinatura do webhook",
        hint: "Crie um endpoint de webhook no painel da Stripe com o endereço e os eventos acima. Depois, copie a chave de assinatura, que começa com whsec_.",
      },
    },
  }),
});
