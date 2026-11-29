# 剧本工坊 · Script Workbench

AI 辅助剧本/故事/文案生成工具

**永久链接**: https://Ferry605.github.io/script-workbench/

## 功能
- 11 种文体生成（短片/电影/剧集/单场戏/广告/Vlog/海龟汤/微小说/作文/剧本杀/故事）
- 成文工坊（200-3000字完整文章）
- 改善用词（精准词汇替换）
- 择命令（AI 指令模板）
- 三语切换（中/EN/日）
- **鸿篇工坊（长篇小说）**：设定题材/主题/目标字数，一键生成几十万字长篇，含分卷大纲、人物弧光、伏笔线索、场景级剧情规划、逐章正文自动扩写与全书润色；支持 TXT / Markdown / 大纲 MD / JSON 存档四种导出。（[novel.html](novel.html)）

## 鸿篇工坊 · 长篇小说
入口：工作台 →「长篇与编辑」页 →「打开鸿篇工坊」，或直接访问 https://Ferry605.github.io/script-workbench/novel.html

流程：设定 → 构纲（分卷大纲） → 剧情规划（场景级目标/阻碍/伏笔） → 自动扩写（逐章正文） → 全书润色 → 交稿导出。

- 字数可控：默认 20 万字，可达几十万；实测 20 万字目标达成率约 90%。
- 纯前端本机生成，不联网、不调用任何 AI 接口，无需 API Key。
- 生成引擎见 `novel.js`（UMD，可在 Node 下 require 测试）。

## 访问
直接打开 https://Ferry605.github.io/script-workbench/ 即可使用
