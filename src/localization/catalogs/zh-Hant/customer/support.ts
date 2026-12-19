import type { CustomerTexts } from "../../en/customer/index.ts";

export const support: CustomerTexts["support"] = {
  tickets: {
    subject: "主旨",
    department: "部門",
    state: "狀態",
    lastReply: "最新訊息時間",
    empty: "您尚未聯絡過我們。",
  },
  question: {
    visitor: "如果您有帳戶，請先登入，這樣我們就能知道您指的是哪項服務。",
    email: "電子郵件地址",
    emailHint: "我們會將回覆寄到此信箱。",
    department: "部門",
    service: "相關服務",
    noService: "無特定服務",
    subject: "主旨",
    message: "內容",
    priority: "優先順序",
    send: "傳送",
    nobody: "目前暫不接收訊息。",
  },
  ticket: {
    sent: "謝謝。我們已收到您的訊息。",
    number: "編號",
    guest: "只有透過本頁的網址才能返回此處。我們就此工單寄出的郵件中也有該網址。",
    you: "您",
    reply: "回覆我們",
    live: "新的回覆會自動顯示在此處。",
    closed: "此工單已關閉。如果您再次回覆，工單將重新開啟。",
    solved: "問題都解決了嗎？您可以關閉此工單，傳送新訊息即可重新開啟。",
    close: "關閉工單",
    rate: "您對這則回覆滿意嗎？",
  },
};
