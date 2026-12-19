import type { StaffTexts } from "../../en/staff/index.ts";

export const profile: StaffTexts["profile"] = {
  own: {
    name: "姓名",
    nameHint: "客戶會在您回覆的工單旁看到它。",
    language: "語言",
    languageHint: "用於這些頁面和您收到的郵件。",
    timeZone: "時區",
    timeZoneNone: "使用瀏覽器的時區",
  },
  keys: {
    intro: "使用金鑰，您的程式可以透過 API 執行您在這裡能做的一切操作。",
    manual: "API 說明（OpenAPI）",
    add: "新增金鑰",
    description: "用途",
    descriptionHint: "方便您日後區分各個金鑰。",
    networks: "允許使用的來源",
    networksHint: "每行一個位址或網段，例如 203.0.113.7 或 2001:db8::/32。留空則可從任何地方使用。",
    create: "建立金鑰",
    fresh: "您的新金鑰",
    freshHint: "請立即複製並妥善保管，之後不會再顯示。",
    header: "程式在每次請求中透過此標頭傳送：",
    kept: "我已複製",
    anywhere: "任何地方",
    createdAt: "建立時間",
    lastUsedAt: "上次使用",
    never: "從未",
    question: (name: string) => `要刪除金鑰「${name}」嗎？`,
    consequence: "使用它的程式將立即無法再執行任何操作。",
  },
};
