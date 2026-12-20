import type { CustomerTexts } from "../../en/customer/index.ts";

export const content: CustomerTexts["content"] = {
  news: {
    empty: "目前沒有最新消息。",
    all: "所有最新消息",
    archive: "按月份",
    share: "分享",
    feed: "最新消息訂閱源",
  },
  help: {
    search: "您在找什麼？",
    empty: "目前沒有文章。",
    found: (search) => `「${search}」的搜尋結果`,
    nothing: "找不到任何內容，換個關鍵字試試吧。",
    all: "所有主題",
    path: "目前位置",
    changed: "最後更新",
    useful: "這篇文章對您有幫助嗎？",
    thanks: "感謝您的意見回饋。",
    sorry: "很抱歉沒能幫到您。請聯絡我們，我們很樂意為您解答。",
    ask: "沒有找到您需要的內容？",
    files: "檔案",
    elsewhere: "位於其他網站",
    tags: "標籤",
    related: "相關文章",
    tagged: (tag) => `帶有「${tag}」標籤的文章`,
    votes: (useful, all) => `${all} 位讀者中有 ${useful} 位認為有幫助。`,
  },
  status: {
    kind: "類型",
    calm: "目前沒有已知問題。",
    current: "目前及計畫中",
    past: "過往事件",
    begin: "開始",
    end: "結束",
  },
};
