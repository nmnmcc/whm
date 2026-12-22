/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  gateways: { alipay: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "Alipay",
    about: "Customers in mainland China pay in yuan on Alipay's page, on a computer or a telephone.",
    pay: "Pay with Alipay",
    settings: {
      appId: {
        label: "App ID",
        hint: "The APPID under the name of your app in the Alipay Open Platform (支付宝开放平台).",
      },
      privateKey: {
        label: "App private key",
        hint: "Made by Alipay's key tool together with the app public key, which you set in your app under 开发设置 › 接口加签方式（密钥/证书）.",
      },
      alipayPublicKey: {
        label: "Alipay public key",
        hint: "Shown under 开发设置 › 接口加签方式（密钥/证书） once the app public key is set there.",
      },
      sellerId: { label: "Partner ID (PID)", hint: "The ID of your Alipay account: 16 digits that begin with 2088." },
      sandbox: {
        label: "Test environment",
        hint: "Uses Alipay's sandbox (沙箱环境), which has an app ID and keys of its own.",
      },
    },
  }),
  "zh-Hans": words({
    label: "支付宝",
    about: "中国大陆的客户在支付宝页面上以人民币付款，电脑和手机均可。",
    pay: "使用支付宝付款",
    settings: {
      appId: { label: "应用 ID（APPID）", hint: "支付宝开放平台中应用名称下方的数字串。" },
      privateKey: {
        label: "应用私钥",
        hint: "由支付宝密钥工具与应用公钥一同生成；应用公钥在应用的“开发设置 › 接口加签方式（密钥/证书）”中设置。",
      },
      alipayPublicKey: {
        label: "支付宝公钥",
        hint: "设置应用公钥后，显示在“开发设置 › 接口加签方式（密钥/证书）”中。",
      },
      sellerId: { label: "合作伙伴身份（PID）", hint: "您的支付宝账号 ID：以 2088 开头的 16 位数字。" },
      sandbox: { label: "测试环境", hint: "使用支付宝沙箱环境，其应用 ID 和密钥与正式环境不同。" },
    },
  }),
  "zh-Hant": words({
    label: "支付寶",
    about: "中國大陸的客戶在支付寶頁面上以人民幣付款，電腦和手機皆可。",
    pay: "使用支付寶付款",
    settings: {
      appId: { label: "應用 ID（APPID）", hint: "「支付宝开放平台」中應用名稱下方的數字。" },
      privateKey: {
        label: "應用私鑰",
        hint: "由支付寶密鑰工具與應用公鑰一併產生；應用公鑰在應用的「开发设置 › 接口加签方式（密钥/证书）」中設定。",
      },
      alipayPublicKey: {
        label: "支付寶公鑰",
        hint: "設定應用公鑰後，顯示於「开发设置 › 接口加签方式（密钥/证书）」中。",
      },
      sellerId: { label: "合作夥伴 ID（PID）", hint: "您的支付寶帳號 ID：以 2088 開頭的 16 位數字。" },
      sandbox: { label: "測試環境", hint: "使用支付寶的「沙箱环境」，其應用 ID 和密鑰與正式環境不同。" },
    },
  }),
  ja: words({
    label: "Alipay（アリペイ）",
    about: "中国本土の顧客が、パソコンまたはスマートフォンで Alipay（アリペイ）のページから人民元で支払います。",
    pay: "Alipay（アリペイ）で支払う",
    settings: {
      appId: {
        label: "アプリ ID（APPID）",
        hint: "Alipay 開放平台（支付宝开放平台）でアプリ名の下に表示される数字です。",
      },
      privateKey: {
        label: "アプリの秘密鍵",
        hint: "Alipay の鍵ツールでアプリの公開鍵と一緒に作成したものです。公開鍵はアプリの「开发设置 › 接口加签方式（密钥/证书）」で設定します。",
      },
      alipayPublicKey: {
        label: "Alipay の公開鍵",
        hint: "アプリの公開鍵を設定すると、「开发设置 › 接口加签方式（密钥/证书）」に表示されます。",
      },
      sellerId: { label: "パートナー ID（PID）", hint: "Alipay アカウントの ID で、2088 で始まる 16 桁の数字です。" },
      sandbox: {
        label: "テスト環境",
        hint: "Alipay のサンドボックス（沙箱环境）を使います。アプリ ID と鍵は本番とは別です。",
      },
    },
  }),
  de: words({
    label: "Alipay",
    about:
      "Die Kundschaft in Festlandchina zahlt in Yuan auf der Seite von Alipay, am Computer oder auf dem Smartphone.",
    pay: "Mit Alipay bezahlen",
    settings: {
      appId: {
        label: "App-ID",
        hint: "Die APPID unter dem Namen Ihrer App in der Alipay Open Platform (支付宝开放平台).",
      },
      privateKey: {
        label: "Privater Schlüssel der App",
        hint: "Vom Schlüsselwerkzeug von Alipay zusammen mit dem öffentlichen Schlüssel der App erzeugt, den Sie in Ihrer App unter 开发设置 › 接口加签方式（密钥/证书） hinterlegen.",
      },
      alipayPublicKey: {
        label: "Öffentlicher Schlüssel von Alipay",
        hint: "Steht unter 开发设置 › 接口加签方式（密钥/证书）, sobald dort der öffentliche Schlüssel der App hinterlegt ist.",
      },
      sellerId: { label: "Partner-ID (PID)", hint: "Die ID Ihres Alipay-Kontos: 16 Ziffern, die mit 2088 beginnen." },
      sandbox: {
        label: "Testumgebung",
        hint: "Verwendet die Sandbox von Alipay (沙箱环境) mit eigener App-ID und eigenen Schlüsseln.",
      },
    },
  }),
  fr: words({
    label: "Alipay",
    about: "Les clients de Chine continentale paient en yuans sur la page d’Alipay, sur ordinateur ou sur téléphone.",
    pay: "Payer avec Alipay",
    settings: {
      appId: {
        label: "ID de l’application",
        hint: "L’APPID sous le nom de votre application dans l’Alipay Open Platform (支付宝开放平台).",
      },
      privateKey: {
        label: "Clé privée de l’application",
        hint: "Créée par l’outil de clés d’Alipay avec la clé publique de l’application, que vous définissez dans votre application sous 开发设置 › 接口加签方式（密钥/证书）.",
      },
      alipayPublicKey: {
        label: "Clé publique d’Alipay",
        hint: "Affichée sous 开发设置 › 接口加签方式（密钥/证书） une fois que la clé publique de l’application y est définie.",
      },
      sellerId: {
        label: "ID partenaire (PID)",
        hint: "L’identifiant de votre compte Alipay : 16 chiffres commençant par 2088.",
      },
      sandbox: {
        label: "Environnement de test",
        hint: "Utilise le bac à sable d’Alipay (沙箱环境), qui a son propre ID d’application et ses propres clés.",
      },
    },
  }),
  "pt-BR": words({
    label: "Alipay",
    about: "Os clientes da China continental pagam em yuan na página do Alipay, no computador ou no celular.",
    pay: "Pagar com Alipay",
    settings: {
      appId: {
        label: "ID do app",
        hint: "O APPID abaixo do nome do seu app na Alipay Open Platform (支付宝开放平台).",
      },
      privateKey: {
        label: "Chave privada do app",
        hint: "Gerada pela ferramenta de chaves do Alipay junto com a chave pública do app, que você define no seu app em 开发设置 › 接口加签方式（密钥/证书）.",
      },
      alipayPublicKey: {
        label: "Chave pública do Alipay",
        hint: "Aparece em 开发设置 › 接口加签方式（密钥/证书） depois que a chave pública do app é definida lá.",
      },
      sellerId: { label: "ID de parceiro (PID)", hint: "O ID da sua conta Alipay: 16 dígitos que começam com 2088." },
      sandbox: {
        label: "Ambiente de testes",
        hint: "Usa o sandbox do Alipay (沙箱环境), que tem ID de app e chaves próprios.",
      },
    },
  }),
});
