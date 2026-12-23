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
    about: "Mainland China, CNY",
    pay: "Pay with Alipay",
    settings: {
      appId: {
        label: "App ID",
        hint: "支付宝开放平台 › APPID",
      },
      privateKey: {
        label: "App private key",
        hint: "开发设置 › 接口加签方式",
      },
      alipayPublicKey: {
        label: "Alipay public key",
        hint: "开发设置 › 接口加签方式",
      },
      sellerId: { label: "Partner ID (PID)", hint: "16 digits, 2088…" },
      sandbox: {
        label: "Test environment",
      },
    },
  }),
  "zh-Hans": words({
    label: "支付宝",
    about: "中国大陆，人民币（CNY）",
    pay: "使用支付宝付款",
    settings: {
      appId: { label: "应用 ID（APPID）" },
      privateKey: {
        label: "应用私钥",
      },
      alipayPublicKey: {
        label: "支付宝公钥",
      },
      sellerId: { label: "合作伙伴身份（PID）", hint: "16 位数字，2088…" },
      sandbox: { label: "测试环境" },
    },
  }),
  "zh-Hant": words({
    label: "支付寶",
    about: "中國大陸，人民幣（CNY）",
    pay: "使用支付寶付款",
    settings: {
      appId: { label: "應用 ID（APPID）" },
      privateKey: {
        label: "應用私鑰",
      },
      alipayPublicKey: {
        label: "支付寶公鑰",
      },
      sellerId: { label: "合作夥伴 ID（PID）", hint: "16 位數字，2088…" },
      sandbox: { label: "測試環境" },
    },
  }),
  ja: words({
    label: "Alipay（アリペイ）",
    about: "中国本土、人民元（CNY）",
    pay: "Alipay（アリペイ）で支払う",
    settings: {
      appId: {
        label: "アプリ ID（APPID）",
      },
      privateKey: {
        label: "アプリの秘密鍵",
      },
      alipayPublicKey: {
        label: "Alipay の公開鍵",
      },
      sellerId: { label: "パートナー ID（PID）", hint: "16 桁、2088…" },
      sandbox: {
        label: "テスト環境",
      },
    },
  }),
  de: words({
    label: "Alipay",
    about: "Festlandchina, CNY",
    pay: "Mit Alipay bezahlen",
    settings: {
      appId: {
        label: "App-ID",
      },
      privateKey: {
        label: "Privater Schlüssel der App",
      },
      alipayPublicKey: {
        label: "Öffentlicher Schlüssel von Alipay",
      },
      sellerId: { label: "Partner-ID (PID)", hint: "16 Ziffern, 2088…" },
      sandbox: {
        label: "Testumgebung",
      },
    },
  }),
  fr: words({
    label: "Alipay",
    about: "Chine continentale, CNY",
    pay: "Payer avec Alipay",
    settings: {
      appId: {
        label: "ID de l’application",
      },
      privateKey: {
        label: "Clé privée de l’application",
      },
      alipayPublicKey: {
        label: "Clé publique d’Alipay",
      },
      sellerId: {
        label: "ID partenaire (PID)",
        hint: "16 chiffres, 2088…",
      },
      sandbox: {
        label: "Environnement de test",
      },
    },
  }),
  "pt-BR": words({
    label: "Alipay",
    about: "China continental, CNY",
    pay: "Pagar com Alipay",
    settings: {
      appId: {
        label: "ID do app",
      },
      privateKey: {
        label: "Chave privada do app",
      },
      alipayPublicKey: {
        label: "Chave pública do Alipay",
      },
      sellerId: { label: "ID de parceiro (PID)", hint: "16 dígitos, 2088…" },
      sandbox: {
        label: "Ambiente de testes",
      },
    },
  }),
});
