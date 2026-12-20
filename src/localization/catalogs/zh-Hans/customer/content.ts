import type { CustomerTexts } from "../../en/customer/index.ts";

export const content: CustomerTexts["content"] = {
  news: {
    empty: "暂无新闻。",
    all: "所有新闻",
    archive: "按月份",
    share: "分享",
    feed: "新闻订阅源",
  },
  help: {
    search: "您在找什么？",
    empty: "暂无文章。",
    found: (search) => `“${search}”的搜索结果`,
    nothing: "未找到任何内容，换个关键词试试吧。",
    all: "所有主题",
    path: "当前位置",
    changed: "最后更新",
    useful: "这篇文章对您有帮助吗？",
    thanks: "感谢您的反馈。",
    sorry: "很抱歉没能帮到您。请联系我们，我们很乐意为您解答。",
    ask: "没有找到您需要的内容？",
    files: "文件",
    elsewhere: "位于其他网站",
    tags: "标签",
    related: "相关文章",
    tagged: (tag) => `带有“${tag}”标签的文章`,
    votes: (useful, all) => `${all} 位读者中有 ${useful} 位认为有帮助。`,
  },
  status: {
    kind: "类型",
    calm: "目前没有已知问题。",
    current: "当前及计划中",
    past: "过往事件",
    begin: "开始",
    end: "结束",
  },
};
