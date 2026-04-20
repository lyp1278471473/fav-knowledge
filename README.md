# 藏知 Cangzhi

把抖音收藏从“信息坟场”变成可搜索、可复用、可回顾的本地知识库。

`Cangzhi` 是一个 `Electron + React + Prisma + SQLite` 的本地优先桌面应用。它面向这样一种真实场景：你在抖音收藏了大量有价值的视频，但几天后已经很难再次找到、筛选、复盘和沉淀。这个项目尝试把“收藏”变成“知识资产”。

## 为什么这个项目值得关注

- 本地优先：收藏记录、知识卡片、转写结果默认落地到本机，不依赖在线 SaaS 托管。
- 真正可用：不是单页 demo，而是已经打通了登录、同步、转写、分析、搜索、导出这条主链路。
- AI 可插拔：支持 OpenAI 兼容接口，方便接 OpenAI 官方或其他兼容网关。
- 多平台预留：第一版先做抖音，但数据模型和服务边界都为 B 站、小红书等平台扩展留了口子。
- 桌面工作流：适合做“个人知识库”“内容研究库”“选题灵感库”“学习资料库”。

## 当前能力

- 抖音账号连接与授权配置
- 指定日期同步收藏内容
- DOM / hydration / network response 三路合并解析收藏信息
- 本地 SQLite + Prisma 数据落盘
- 字幕优先提取，必要时走 ASR 兜底
- 基于 OpenAI Responses 的结构化知识卡片生成
- 收藏夹建议、关键词、标签、摘要、复盘理由生成
- 本地知识卡片搜索、查看和备注编辑
- Markdown 导出
- 同步日志与错误排查入口

## 适合谁

- 重度收藏短视频，但收藏后几乎不会二次复用的人
- 想把碎片化内容沉淀成知识卡片的个人创作者
- 需要做内容研究、竞品拆解、选题归档的运营或产品团队
- 想研究 `Electron + local-first + AI workflow` 的开发者

## 技术栈

- Desktop shell: Electron
- Frontend: React 19 + TypeScript + Vite + Tailwind CSS
- State: Zustand
- Data: SQLite + Prisma
- Automation / scraping: Playwright
- AI: OpenAI-compatible APIs

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 初始化数据库客户端

```bash
npm run prisma:generate
npm run prisma:push
```

### 3. 复制环境变量

```bash
cp .env.example .env
```

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

### 4. 启动开发环境

```bash
npm run dev
```

如果本机没有可用的 Chromium / Chrome / Edge，先执行：

```bash
npx playwright install chromium
```

## 环境变量

最小可运行配置见 [`.env.example`](./.env.example)。

常用字段：

- `DOUYIN_OAUTH_CLIENT_KEY`
- `DOUYIN_OAUTH_CLIENT_SECRET`
- `DOUYIN_OAUTH_REDIRECT_URI`
- `OPENAI_API_KEY`
- `OPENAI_API_BASE`
- `LLM_MODEL`
- `LOCAL_DB_PATH`
- `DATABASE_URL`

## 打包

开发构建：

```bash
npm run build
```

Windows 便携版：

```bash
npm run dist:win:portable
```

## 项目结构

```text
apps/desktop
  electron/         Electron main process, preload, local backend
  renderer/         React renderer
  shared/           Shared contracts and utilities
prisma/             Prisma schema
scripts/            Build and packaging helpers
docs/               Engineering docs and provider notes
build/              App icons and packaging assets
```

## 当前状态

这是一个正在快速迭代的开源项目，已经具备真实可跑的第一版主链路，但仍有不少值得继续打磨的地方：

- 更稳定的多平台接入层
- 更完整的视频理解与重分析体验
- 更好的知识卡片筛选、标签体系和搜索体验
- 更顺滑的首次配置与授权引导
- 可下载的预编译发行版

欢迎围绕这些方向提 issue 或 PR。

## Roadmap

- 支持更多内容源平台
- 增强收藏夹归类与知识卡片质量
- 增加批量导出与知识库管理能力
- 提供预编译的 Windows 发布包
- 补充自动化测试和 CI 校验

## 合规与说明

- 本项目仅用于处理用户本人有权访问的内容数据。
- 请在遵守目标平台服务条款、法律法规和授权要求的前提下使用本项目。
- 抖音是其各自权利人的商标，本项目与其官方无隶属关系。
- 请不要把本地 `data/`、授权信息、浏览器登录态或任何密钥提交到公共仓库。

## 贡献

欢迎提交 issue、讨论产品方向或直接发起 PR。开始之前请先看 [CONTRIBUTING.md](./CONTRIBUTING.md)。

如果你打算一起把它做成一个真正好用的内容知识库工具，也欢迎直接参与：

- 抓取链路稳定性
- AI 总结质量
- 桌面端体验
- 多平台扩展
- 文档和发布流程

## License

[MIT](./LICENSE)
