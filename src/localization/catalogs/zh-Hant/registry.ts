import type { RegistryWords } from "../en/registry.ts";

export const registry: RegistryWords = {
  person: {
    givenName: "名字",
    givenNameHint: "如果只有一個名字，請填寫在這裡。",
    familyName: "姓氏",
    organization: "組織",
    email: "電子郵件地址",
    phone: "電話",
    phoneHint: "請以 + 和國家／地區代碼開頭。",
  },
  part: {
    contacts: "修改聯絡資料",
    hosts: "自有名稱伺服器",
  },
  back: (domain) => `返回 ${domain}`,
  title: {
    contacts: (domain) => `${domain} 的聯絡資料`,
    hosts: (domain) => `${domain} 之下的名稱伺服器`,
  },
  contacts: {
    hint: "這些是註冊局登記的資料。如果註冊人的姓名、組織或電子郵件地址有所更改，註冊局可能要求原註冊人和新註冊人確認，並在 60 天內禁止轉移此網域。",
    role: {
      registrant: "註冊人",
      admin: "管理聯絡人",
      tech: "技術聯絡人",
      billing: "付款聯絡人",
    },
    other: {
      admin: "由其他人負責管理",
      tech: "由其他人負責技術",
      billing: "由其他人負責付款",
    },
    saved: "聯絡資料已修改。",
  },
  verification: {
    waiting: (email) =>
      `電子郵件地址 ${email} 尚未驗證。註冊商已向此地址寄出一封附有連結的郵件。如果 15 天內沒有開啟連結，網域將停止運作。`,
    changing: "註冊人變更正在等待原註冊人或新註冊人確認，雙方都已收到相關郵件。",
    resend: "重新寄出郵件",
    sent: "郵件已寄出。",
  },
  hosts: {
    hint: (example) =>
      `以網域本身命名的名稱伺服器，例如 ${example}。只有在註冊局登記了它們的位址，其他人才能找到它們。`,
    none: "目前還沒有。",
    name: "名稱",
    addresses: "位址",
    add: "登記名稱伺服器",
    label: (domain) => `.${domain} 前面的名稱`,
    labelHint: "如果已經登記，其位址將被取代。",
    addressLines: "IP 位址，每行一個",
    addressHint: "IPv4 或 IPv6 位址，例如 203.0.113.10 和 2001:db8::10。",
    saved: "名稱伺服器已在註冊局登記。",
    question: (host) => `要刪除 ${host} 嗎？`,
    consequence: "使用它的網域將無法連線。",
    removal: "刪除名稱伺服器",
    noList: "註冊商沒有提供清單，請輸入要刪除的名稱伺服器名稱。",
    removed: "名稱伺服器已刪除。",
  },
  release: {
    title: "轉到其他服務商",
    hint: "英國的網域透過新服務商的標籤移交。移交後，此網域會立即離開我們，我們無法再對其作任何更改。",
    tag: "新服務商的標籤",
    tagHint: "請向新服務商索取，也稱為 IPS 標籤。",
    send: (domain) => `移交 ${domain}`,
  },
  removal: {
    title: "刪除網域",
    hint: "不再需要的網域只要不續費，到期後就會失效。只有希望它提前消失時才需要刪除。",
    remove: "刪除網域",
    question: (domain) => `要徹底刪除 ${domain} 嗎？`,
    consequence: "使用此名稱的網站和郵件會立即停止運作，其他人可以註冊此網域。已支付的費用不予退還。",
  },
};
