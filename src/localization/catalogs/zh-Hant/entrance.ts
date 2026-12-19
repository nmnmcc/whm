import type { Entrance } from "../en/entrance.ts";

export const entrance: Entrance = {
  signIn: {
    title: "登入",
    email: "電子郵件地址",
    password: "密碼",
    code: "驗證器中的驗證碼",
    codeHint: "每 30 秒更新一次的六位數字。",
    forgotten: "忘記密碼？",
    register: "建立帳戶",
  },
  forgotten: {
    title: "忘記密碼",
    intro: "請輸入您的電子郵件地址，我們會寄送連結供您設定新密碼。",
    send: "傳送連結",
    sent: "如果有使用此地址的帳戶，連結已寄出，有效期限為一小時。",
  },
  choose: {
    title: "設定密碼",
    password: "新密碼",
    hint: (least: string) => `至少 ${least} 個字元。幾個只有您才會組合在一起的詞語，容易記住又難以猜到。`,
    save: "設定密碼",
    done: "新密碼已設定，您現在可以使用它登入。",
  },
  security: {
    title: "登入與安全",
    password: {
      title: "密碼",
      current: "目前的密碼",
      next: "新密碼",
      save: "變更密碼",
      done: "密碼已變更，其他所有裝置均已登出。",
    },
    totp: {
      title: "兩步驟驗證",
      isOn: "每次登入時都需要輸入驗證器中的驗證碼。",
      isOff: "使用驗證器後，任何人都無法僅憑您的密碼登入。",
      start: "設定驗證器",
      scan: "請使用手機上的驗證器掃描此碼，或輸入下方的金鑰。",
      picture: "供驗證器掃描的 QR 碼",
      key: "金鑰",
      confirm: "請輸入其顯示的驗證碼和您的密碼以確認。",
      turnOn: "啟用",
      turnOff: "停用",
      turnOffHint: "請輸入密碼以停用。",
    },
  },
};
