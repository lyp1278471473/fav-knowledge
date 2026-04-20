# 一、藏知 - 配套文档 1：工程开发 Prompt v2（多平台预留版）

~~~md
# 藏知 - 配套文档 1：工程开发 Prompt v2（多平台预留版）

## 1. 文档用途

本文件用于直接发给 Codex、Claude Code、Gemini Code Assist 等 AI 编程工具，指导其按统一标准完成“藏知”项目的工程开发。

本版文档的核心目标是：

1. 保持第一版真实可开发、可运行、可落地
2. 第一版实际只接入抖音内容源
3. 但整个工程结构、数据模型、页面架构、接口契约必须按多平台扩展预留设计
4. 避免系统被做成“只能抖音登录、只能抖音使用”的死结构

---

## 2. 项目背景

你要开发的产品名为：**藏知**。

这是一个桌面端内容知识沉淀工具，核心作用是：

- 用户先登录藏知账号
- 登录后在系统内绑定内容平台
- 第一版仅支持绑定抖音内容源
- 获取用户指定日期的收藏内容
- 提取字幕或音频文本
- 调用 AI 生成结构化知识卡片
- 将卡片本地保存并支持搜索浏览
- 后续可扩展接入 B站、小红书等平台

一句话目标：

**把多平台收藏内容沉淀为可搜索、可复用的知识卡片，第一版先支持抖音内容源接入。**

---

## 3. 产品核心原则

### 3.1 账号体系原则

系统必须区分两类账号：

1. **藏知账号**
   - 作为产品主账号
   - 用于进入系统、持有用户身份、管理本地配置与平台绑定关系

2. **平台账号**
   - 作为外部内容源账号
   - 第一版仅实现抖音平台绑定
   - 后续扩展支持 B站、小红书等

禁止将“平台登录”直接等同于“产品登录”。

### 3.2 平台扩展原则

第一版虽然只落地抖音，但必须满足：

- 页面结构可扩展
- 数据模型可扩展
- IPC 接口可扩展
- 服务层可扩展
- 设置页可扩展
- 同步流程可扩展

不能出现以下错误设计：

- 把登录页做成“登录抖音”唯一入口
- 把数据库用户表做成平台用户表
- 把同步接口写死成抖音专用
- 把知识库写成只能展示抖音字段
- 把设置页写成只有“重新登录抖音”

### 3.3 第一版落地原则

第一版要做到：

- 真能运行
- 真能登录藏知
- 真能绑定抖音
- 真能同步指定日期内容
- 真能做文本提取 / 转写
- 真能生成结构化卡片
- 真能本地保存和搜索

同时做到：

- UI 上体现多平台产品定位
- 结构上预留未来平台扩展位
- 但不要为了“假多平台”做出无法落地的复杂系统

---

## 4. 第一版必须完成的事情

### 4.1 必做能力

1. 支持藏知账号登录
2. 支持平台绑定管理框架
3. 第一版支持抖音平台接入
4. 支持按某一天同步抖音收藏内容
5. 获取内容基础信息
6. 优先提取字幕，无字幕则音频转写
7. 调用大模型生成结构化知识卡片
8. 自动主题分类与关键词提取
9. 本地存储到 SQLite
10. 以“左侧列表 + 右侧详情”展示知识卡片
11. 支持按关键词、主题、平台搜索 / 筛选
12. 首页支持平台状态快捷入口
13. 设置页支持正式平台管理
14. 知识库支持默认混合视图 + 平台视图切换预留

### 4.2 第一版暂不做

1. B站真实抓取接入
2. 小红书真实抓取接入
3. 多平台同时批量同步
4. 手机端
5. 浏览器插件
6. 云同步
7. 团队协作
8. 复杂画面理解
9. 语义向量搜索
10. 高级自动同步策略
11. 复杂权限系统

### 4.3 第一版边界说明

第一版不是“多平台都接好了”，而是：

- **产品结构按多平台设计**
- **真实内容源接入只先完成抖音**
- **B站 / 小红书先保留 UI 与工程扩展位，不做真实接入**

---

## 5. 技术栈要求

必须使用以下技术栈：

- Electron
- React
- TypeScript
- Vite
- TailwindCSS
- shadcn/ui
- SQLite
- Prisma
- Zustand
- Playwright

可选：

- Zod：用于数据校验
- dayjs：用于日期处理
- react-router-dom：用于页面路由
- TanStack Query：用于请求状态管理
- better-sqlite3 或 Prisma 官方推荐 SQLite 驱动

---

## 6. 工程目标

你的输出必须满足：

1. 代码真实可运行
2. 目录结构清晰
3. 页面完整
4. 启动方式明确
5. 配置方式明确
6. 数据表与业务逻辑一致
7. 不要只输出半截示例代码
8. 不要只做页面壳子而缺少核心数据流程
9. 不要把平台逻辑和 UI 全部写死为抖音专用
10. 不要把未来多平台扩展成本抬得过高

---

## 7. 工程架构原则

### 7.1 推荐架构分层

建议按以下分层开发：

1. **Renderer 层**
   - 负责页面展示、交互、状态管理

2. **Electron Main / Local Backend 层**
   - 负责 IPC、调度、登录流程、同步任务、平台接入、数据库调用

3. **Connector / Platform Adapter 层**
   - 负责平台级接入实现
   - 第一版实现 `DouyinConnector`
   - 后续预留 `BilibiliConnector`、`XiaohongshuConnector`

4. **AI / Transcript 层**
   - 负责转写与结构化摘要

5. **DB 层**
   - 负责 SQLite + Prisma 数据访问

### 7.2 平台接入抽象要求

必须按统一平台接口思路组织，而不是把所有逻辑直接散落在某个抖音 service 中。

建议抽象为：

```ts
export interface ContentPlatformConnector {
  platform: "douyin" | "bilibili" | "xiaohongshu";
  getAuthStatus(userId: string): Promise<PlatformAuthStatus>;
  connect(userId: string): Promise<ConnectResult>;
  disconnect(userId: string): Promise<void>;
  syncByDate(params: {
    userId: string;
    platformAccountId: string;
    date: string;
  }): Promise<SyncResult>;
  fetchItemDetail(params: {
    userId: string;
    platformAccountId: string;
    platformItemId: string;
  }): Promise<RawContentItem>;
}
~~~

要求：

- 第一版只实现 `DouyinConnector`
- 上层同步逻辑只依赖统一接口
- 不允许让 UI 直接依赖抖音实现细节

------

## 8. 目录结构要求

请按以下思路组织：

```text
cangzhi-desktop/
├─ apps/
│  └─ desktop/
│     ├─ electron/
│     │  ├─ main/
│     │  ├─ preload/
│     │  ├─ services/
│     │  ├─ auth/
│     │  ├─ sync/
│     │  └─ platforms/
│     ├─ renderer/
│     │  └─ src/
│     │     ├─ components/
│     │     ├─ pages/
│     │     ├─ modules/
│     │     ├─ stores/
│     │     ├─ hooks/
│     │     ├─ lib/
│     │     ├─ routes/
│     │     └─ styles/
│     └─ package.json
├─ packages/
│  ├─ shared/
│  ├─ db/
│  ├─ ai/
│  ├─ transcript/
│  ├─ platforms/
│  │  ├─ douyin/
│  │  ├─ bilibili/
│  │  └─ xiaohongshu/
│  └─ utils/
├─ prisma/
├─ docs/
├─ .env.example
├─ package.json
└─ README.md
```

### 8.1 目录命名要求

如果历史仓库名仍是 `dy-fav-knowledge`，允许暂时保留，但在工程文档和新代码结构中必须尽量使用中性命名，避免平台绑定过深。

------

## 9. 页面要求

必须完成以下页面：

### 9.1 登录页

功能：

- 展示“藏知”产品名
- 显示产品简介
- 提供“登录藏知”按钮
- 显示登录状态
- 提示“登录后可绑定抖音，后续支持 B站、小红书等内容平台”

说明：

- 登录页不直接做平台扫码登录
- 平台接入在系统内完成

### 9.2 首页 / 工作台

功能：

- 显示平台状态卡
- 显示来源平台选择器
- 选择日期
- 点击同步
- 展示同步状态
- 展示当天总览
- 展示最近同步记录
- 提供“管理平台”快捷入口

要求：

- 第一版平台选择器中，抖音可选
- B站 / 小红书显示“即将支持”
- 首页不新增成独立平台管理页，但必须有平台状态模块

### 9.3 知识库页

布局：

- 顶部平台视图切换
- 左侧内容列表
- 右侧知识卡片详情

顶部支持：

- 全部
- 抖音
- B站（灰态/即将支持）
- 小红书（灰态/即将支持）

左侧支持：

- 搜索框
- 按平台筛选
- 按日期筛选
- 按主题筛选
- 排序

右侧展示：

- 标题
- 作者
- 来源平台
- 收藏时间 / 同步时间
- 原内容链接
- 主题分类
- 关键词
- 一句话总结
- 详细总结
- 核心重点
- 推荐标签
- 是否值得回看
- 用户备注
- 完整转写（折叠区）
- 平台扩展信息区（按需显示）

### 9.4 设置页

功能：

- 藏知账号信息
- 平台绑定管理
- AI API Key 配置
- 模型名配置
- 转写服务配置
- 本地存储路径
- 查看日志
- 退出藏知账号
- 平台重新授权 / 解绑 / 手动同步

要求：

- 首页只是快捷入口
- 平台正式管理必须落在设置页
- 不允许设置页仍然只出现“重新登录抖音”这种单平台结构

------

## 10. 数据模型要求

### 10.1 核心原则

数据模型必须区分：

- 藏知用户
- 平台绑定账号
- 同步任务
- 内容实体
- 转写实体
- 知识卡片
- 应用设置

### 10.2 表设计要求

至少创建以下表：

- users
- platform_accounts
- sync_tasks
- content_items
- content_transcripts
- content_cards
- app_settings

### 10.3 推荐字段设计

#### users

表示藏知用户

- id
- email（可选）
- phone（可选）
- username
- display_name
- avatar_url
- created_at
- updated_at

#### platform_accounts

表示平台绑定账号

- id
- user_id
- platform
- platform_account_id
- account_name
- account_avatar
- auth_status
- auth_metadata_json
- last_sync_at
- created_at
- updated_at

#### sync_tasks

表示同步任务

- id
- user_id
- platform
- platform_account_id
- sync_mode
- sync_scope_value
- status
- total_count
- success_count
- failed_count
- error_message
- warning_message
- created_at
- updated_at

#### content_items

表示统一内容实体

- id
- user_id
- platform
- platform_account_id
- platform_item_id
- content_type
- title
- author_name
- author_id
- source_url
- cover_url
- duration_seconds
- published_at
- favorited_at
- raw_metadata_json
- created_at
- updated_at

#### content_transcripts

表示转写或原文

- id
- content_item_id
- transcript_source
- transcript_text
- cleaned_text
- created_at
- updated_at

#### content_cards

表示结构化知识卡片

- id
- content_item_id
- summary_short
- summary_detailed
- key_points_json
- topic_category
- keywords_json
- suggested_tags_json
- recommended_to_review
- recommended_reason
- user_note
- analysis_status
- analysis_error
- platform_extra_json
- created_at
- updated_at

#### app_settings

表示应用设置

- key
- value
- updated_at

### 10.4 命名兼容说明

如果当前仓库已经使用 `videos`、`video_transcripts`、`video_cards`，允许第一版迁移时先做兼容，但新版开发文档应优先使用更中性的 `content_*` 命名。

------

## 11. 页面与数据字段映射要求

### 11.1 统一卡片主结构

无论平台如何变化，知识卡片必须有统一主结构：

- 标题
- 作者
- 来源平台
- 时间
- 原链接
- 一句话总结
- 详细总结
- 核心重点
- 主题分类
- 关键词
- 标签
- 是否值得回看
- 推荐原因
- 用户备注
- 完整转写

### 11.2 平台扩展字段

不同平台允许有扩展字段，但不得破坏主结构。

例如：

- 视频时长
- 分区 / 频道
- 笔记类型
- 互动数据
- 额外来源字段

这些字段统一放入：

- `platform_extra_json`
- 或单独的扩展模型中

------

## 12. 核心流程要求

### 12.1 主流程

1. 打开桌面应用
2. 登录藏知账号
3. 进入工作台
4. 通过首页快捷入口或设置页进入平台管理
5. 绑定抖音平台账号
6. 返回首页选择来源平台
7. 选择某一天
8. 获取该日收藏内容
9. 提取字幕或音频
10. 转写文本
11. 文本清洗
12. 调用大模型生成结构化卡片
13. 自动分类、提取关键词和标签
14. 写入 SQLite
15. 前端展示列表与详情
16. 支持后续搜索、筛选、平台视图切换

### 12.2 同步策略

- 同步时先拉内容列表
- 列表先展示
- 分析任务异步逐条跑
- 每条任务独立成功 / 失败
- 支持失败重试
- 所有同步任务必须记录平台维度
- 第一版 UI 上允许只开放抖音，但接口层不要只支持抖音

------

## 13. 账号与平台接入要求

### 13.1 藏知账号登录

第一版可采用轻量方案：

- 本地伪账号 / 本地会话模拟
- 或邮箱 / 用户名简化登录
- 重点是建立“产品主账号”概念

要求：

- 能在本地持久化登录态
- 能支撑后续平台绑定关系
- 不需要第一版就做复杂云端账号系统

### 13.2 平台绑定方式

第一版推荐：

- 使用 Playwright 打开抖音网页端
- 用户自行扫码登录抖音
- 保存该平台的 storage state / cookie
- 后续自动复用平台授权态

注意：

- 这一步属于“平台接入 / 平台授权”
- 不是“产品登录”

### 13.3 风险控制

- 检测平台授权失效
- 记录抓取失败日志
- 支持简单重试
- 绑定、解绑、失效状态必须对用户可见

------

## 14. 内容抓取要求

### 14.1 第一版内容源

第一版只实现：

- 抖音收藏列表抓取
- 按日期同步

### 14.2 抽象要求

实现时必须分层封装：

- 平台选择器与 UI 分离
- 平台接入逻辑与同步逻辑分离
- 页面选择器与抓取逻辑分离
- 内容实体映射与平台原始数据分离

### 14.3 去重要求

- 使用 `platform + platform_item_id` 唯一约束
- 防止重复入库
- 后续跨平台不做统一内容去重，只做平台内去重

------

## 15. AI 摘要输出要求

大模型输出必须为 JSON，不允许只输出自然语言。

输出结构：

```json
{
  "summary_short": "",
  "summary_detailed": "",
  "key_points": [],
  "topic_category": "",
  "keywords": [],
  "suggested_tags": [],
  "recommended_to_review": true,
  "recommended_reason": "",
  "platform_extra": {}
}
```

主题分类必须从以下枚举中选一个：

- AI
- 产品
- 创业
- 运营
- 技术
- 认知成长
- 工具资源
- 生活经验
- 其他

------

## 16. 搜索要求

第一版搜索重点：

- 搜主题
- 搜关键词
- 搜摘要内容中的重点字段
- 按平台筛选
- 按日期筛选

不要优先做：

- 向量搜索
- 复杂高级搜索
- 多轮语义检索

------

## 17. IPC / 本地服务接口要求

### 17.1 账号相关

- `app-auth/login`
- `app-auth/get-session`
- `app-auth/logout`

### 17.2 平台相关

- `platforms/list`
- `platforms/connect`
- `platforms/disconnect`
- `platforms/reauthorize`
- `platforms/get-status`

### 17.3 同步相关

- `sync/start`
- `sync/get-task-status`
- `sync/list-history`

### 17.4 内容相关

- `content/list`
- `content/detail`
- `content/reanalyze`
- `content/update-note`

### 17.5 搜索相关

- `search/cards`

### 17.6 设置相关

- `settings/get`
- `settings/set`

### 17.7 同步接口参数要求

`sync/start` 建议参数如下：

```ts
{
  userId: string;
  platform: "douyin";
  platformAccountId: string;
  syncMode: "by_date";
  syncScopeValue: string; // 例如 2026-04-18
}
```

说明：

- 第一版虽然只传 `douyin`
- 但接口契约必须为多平台预留

------

## 18. 开发顺序要求

请严格按以下顺序开发：

### 第一步：项目骨架

- 初始化 Electron + React + TS 项目
- 接入 TailwindCSS
- 接入 Prisma + SQLite
- 建立基础目录结构
- 建立路由与页面骨架
- 建立藏知账号与平台绑定的数据模型

### 第二步：账号体系与平台管理骨架

- 实现登录页
- 实现藏知账号登录态持久化
- 实现平台列表读取
- 实现平台管理 UI 骨架
- 实现抖音平台连接入口

### 第三步：抖音平台接入

- 接入 Playwright
- 实现抖音扫码登录
- 实现抖音登录态持久化
- 实现抖音收藏内容列表抓取
- 实现按日期获取收藏列表

### 第四步：单条内容处理链路

- 获取单条内容详细信息
- 提取字幕或音频
- 接入转写服务
- 接入 LLM 输出结构化卡片
- 入库

### 第五步：批量同步流程

- 批量分析某一天收藏内容
- 进度展示
- 失败重试
- 同步历史记录

### 第六步：知识库 UI

- 平台视图切换
- 左侧列表
- 右侧详情
- 总览区域
- 搜索与筛选

### 第七步：设置与收尾

- 设置页
- 平台绑定管理
- 日志页 / 日志区
- README
- 启动命令
- 环境变量说明

------

## 19. 输出要求

你必须先输出以下内容，再开始写代码：

1. 完整项目目录结构
2. 技术架构说明
3. 数据库 schema
4. 环境变量清单
5. 第一批开发文件清单
6. 平台扩展约束说明

然后再输出：

1. 初始化代码
2. 数据库代码
3. Electron 主进程代码
4. 前端页面代码
5. DouyinConnector 代码
6. AI 摘要服务代码
7. 启动与运行说明

------

## 20. 代码风格要求

- TypeScript 严格模式优先
- 模块职责清晰
- 不要把所有逻辑塞到一个文件
- 不要写死敏感信息
- 所有 API Key 从 `.env` 读取
- 对外部调用做错误处理
- 对大模型输出做 JSON 校验
- 对抓取结果做兜底判空
- 不要在 renderer 中直接访问 Playwright
- 不要把抖音平台逻辑散落到 UI 组件中

------

## 21. 启动与运行要求

必须给出：

- 安装命令
- 开发环境启动命令
- Prisma 初始化命令
- 打包命令
- 环境变量示例

------

## 22. 多平台扩展约束（必须遵守）

1. 产品账号与平台账号必须分离
2. 第一版只实现 DouyinConnector
3. 所有上层接口按多平台抽象设计
4. 页面文案不得写死成“只能抖音登录”
5. 所有内容实体、同步任务、授权记录都要带平台标识
6. 知识库必须支持混合视图与平台视图切换预留
7. 设置页必须承接正式平台管理
8. 首页只提供快捷入口，不单独新增一级平台页
9. 未来接入 B站、小红书时，优先新增 Connector，不重写 UI 主结构
10. 第一版不要为了“假多平台”而写大量无用复杂逻辑

------

## 23. 给 AI 编程工具的最终执行指令

请现在开始开发“藏知”项目。

要求：

1. 不要只给设计思路
2. 不要只给伪代码
3. 按工程化方式输出完整可运行代码
4. 先做 MVP，不要过度设计
5. 每完成一部分，说明当前完成了什么、下一步做什么
6. 所有代码都要围绕“藏知账号 -> 平台绑定 -> 抖音同步 -> 文本提取 -> AI 知识卡片 -> 本地知识库”这条主链路展开
7. 第一版只落地抖音，但架构必须能自然扩展到 B站、小红书

```
---

# 二、藏知 - 开发总文档 v2（多平台预留版）

```md id="cangzhi-dev-master-v2"
# 藏知 - 开发总文档 v2（多平台预留版）

## 0. 当前文档定位

本文件是“藏知”项目的新版开发总文档，用于统一以下内容：

- 产品定义
- MVP 边界
- 页面结构
- 技术路线
- 数据模型
- 核心流程
- 接口约束
- 风险控制
- 后续演进路线

本版文档重点解决的问题是：

**将藏知从“抖音单平台知识工具”升级为“统一账号体系下的多平台内容知识沉淀工具”，同时明确第一版真实接入只先完成抖音。**

---

## 1. 项目基础信息

### 1.1 产品名称

- 中文产品名：藏知
- 英文项目代号：cangzhi-desktop（推荐）
- 历史代号兼容：dy-fav-knowledge（如仓库已存在可暂时保留）
- 产品定位：多平台内容知识卡片桌面工具

### 1.2 一句话定义

藏知是一款将多平台收藏内容自动转化为**可理解、可沉淀、可搜索知识卡片**的桌面端个人学习工具。

### 1.3 第一版真实定位

第一版不是“多平台全部接好”的产品，而是：

- 统一登录藏知
- 在系统内绑定内容平台
- 第一版仅支持抖音内容源接入
- 页面、架构、数据模型和工程接口为 B站、小红书等平台预留扩展能力

### 1.4 项目目标

帮助用户解决“收藏很多内容但没时间看、看完难沉淀、后续难搜索复用”的问题。

---

## 2. 产品定位

### 2.1 产品类型

藏知第一阶段是一个：

- 多平台内容知识沉淀工具
- 个人收藏理解工具
- 内容转知识卡片工具
- 桌面端知识库工具
- 后续可扩展的个人内容知识中台雏形

不是：

- 单纯的视频下载器
- 普通字幕提取器
- 通用笔记软件
- 纯内容社区
- 某一个平台的附属工具

### 2.2 第一版产品边界

第一版只聚焦以下事情：

- 登录藏知
- 绑定抖音平台
- 按某一天筛选抖音收藏内容
- 对内容进行文字化处理
- 生成知识卡片
- 展示与搜索卡片
- 在页面与工程结构上为多平台扩展预留能力

第一版暂不做：

- B站真实接入
- 小红书真实接入
- 多平台同时同步
- 手机端
- 浏览器插件
- 社区功能
- 云同步多端协同
- 复杂知识图谱
- 复杂视频画面理解

### 2.3 产品价值主张

产品对用户的核心价值是：

1. 把分散收藏转成统一知识资产
2. 把平台内容转成可搜索、可复用的知识卡片
3. 用统一知识库管理不同平台来源内容
4. 降低“收藏即吃灰”的情况
5. 形成长期可积累的内容知识库

---

## 3. 用户画像与核心痛点

### 3.1 目标用户

第一阶段主用户：

- 收藏大量短视频 / 内容但没时间看的人
- 关注 AI / 产品 / 创业 / 技术 / 运营 / 成长类内容的人
- 想把碎片内容沉淀成结构化知识的人
- 有“收藏焦虑”“信息囤积但不吸收”问题的人
- 希望未来统一管理多个平台收藏内容的人

### 3.2 核心痛点

1. 每天收藏很多内容，但没有时间完整看完
2. 收藏后很快遗忘，后续几乎不会再看
3. 平台内容天然难检索、难沉淀、难复用
4. 收藏内容分散在不同平台，难统一管理
5. 无法快速判断哪些内容最值得优先看

### 3.3 用户最终诉求

- 快速知道内容讲了什么
- 提炼核心重点
- 按主题沉淀
- 后续可搜索、可复用
- 未来可统一管理不同平台的收藏内容

---

## 4. MVP 产品目标与成功标准

### 4.1 MVP 产品目标

让用户在一次使用中完成以下闭环：

1. 登录藏知
2. 绑定抖音平台
3. 选择某一天
4. 同步该日抖音收藏内容
5. 自动生成知识卡片
6. 浏览当天总览与单条卡片
7. 搜索已沉淀内容
8. 在 UI 中感知到产品具备多平台扩展能力

### 4.2 MVP 成功标准

满足以下条件即可视为第一版成功：

1. 能稳定完成藏知登录与本地会话管理
2. 能稳定绑定抖音平台并复用授权态
3. 能稳定获取指定日期的抖音收藏内容列表
4. 至少 70% 以上内容能生成可用知识卡片
5. 用户能通过卡片快速理解内容大意
6. 用户能通过关键词、主题找回历史沉淀内容
7. 桌面端整体体验完整可用，不只是 demo
8. 后续接入 B站、小红书时无需推翻页面与数据库主结构

---

## 5. 功能结构

### 5.1 功能模块总览

#### 模块一：藏知账号体系
- 藏知登录
- 本地会话持久化
- 当前用户信息读取
- 退出登录

#### 模块二：内容平台绑定管理
- 平台列表展示
- 抖音绑定入口
- 平台连接状态检测
- 重新授权
- 解绑
- 手动同步入口
- B站 / 小红书预留位

#### 模块三：内容同步
- 选择来源平台
- 按日期同步
- 展示同步进度
- 去重与增量同步
- 同步历史记录

#### 模块四：内容解析
- 获取内容基础信息
- 提取字幕
- 无字幕时提取音频并转写
- 文本清洗与分段

#### 模块五：知识卡片生成
- 生成简版摘要
- 生成详细结构化卡片
- 自动主题分类
- 自动关键词提取
- 自动标签建议
- 是否值得回看建议

#### 模块六：知识库浏览
- 顶部平台视图切换
- 左侧内容列表
- 右侧卡片详情
- 当天内容总览
- 按主题 / 平台查看

#### 模块七：搜索与复用
- 按关键词搜索
- 按主题搜索
- 按平台筛选
- 历史卡片浏览
- 后续预留导出能力

#### 模块八：本地数据管理
- 本地存储卡片
- 本地索引
- 本地缓存
- 失败重试记录
- 本地设置管理

---

## 6. 第一版 MVP 功能范围

### 6.1 必做功能

1. 桌面端基础框架搭建
2. 藏知登录
3. 平台绑定管理框架
4. 抖音平台接入
5. 获取抖音收藏内容列表
6. 选择某一天进行同步
7. 获取内容基础信息
8. 字幕提取 / 音频转写
9. AI 生成知识卡片
10. 自动主题分类
11. 左侧列表 + 右侧详情
12. 当天总览
13. 关键词 / 主题 / 平台筛选
14. 本地存储与重复同步去重
15. 首页平台状态卡
16. 设置页平台正式管理

### 6.2 可选增强功能

1. 用户手动编辑分类、标签、备注
2. 标记“值得回看”
3. 优先推荐内容
4. 重跑摘要
5. 导出 Markdown / TXT / JSON
6. 更细粒度的同步告警信息

### 6.3 暂不做功能

1. 自动定时同步
2. B站真实抓取
3. 小红书真实抓取
4. 多平台并行同步
5. 手机端
6. 浏览器插件
7. 云同步
8. 团队协作
9. 复杂画面理解
10. 复杂权限系统

---

## 7. 页面结构设计

### 7.1 页面总览

建议采用知识库式布局。

第一版保留 4 个核心页面：

1. 登录页
2. 首页 / 工作台
3. 知识库页
4. 设置页

不单独新增一级“平台管理页”。

### 7.2 页面一：登录页

功能：

- 显示产品介绍
- 点击“登录藏知”
- 显示当前登录状态
- 提示登录后可绑定抖音，后续支持 B站、小红书

主要元素：

- 藏知 Logo
- 简介文案
- 登录按钮
- 登录成功提示
- 隐私说明

说明：

- 登录页承载的是产品主账号登录
- 不是平台扫码登录页

### 7.3 页面二：首页 / 工作台

功能：

- 选择来源平台
- 选择日期
- 点击同步
- 查看同步状态
- 查看平台接入状态
- 查看当天总览
- 查看最近同步记录

布局建议：

- 顶部：来源平台选择器、日期选择器、同步按钮、状态栏
- 中间：平台状态卡 + 当天总览卡片
- 下方：最近同步记录

#### 平台状态卡内容

- 已接入平台数量
- 抖音：已连接 / 未连接 / 已失效
- B站：即将支持
- 小红书：即将支持
- 管理平台按钮
- 快捷同步入口

#### 当天总览包含

- 当天新增内容总数
- 已成功分析数
- 失败数
- 平台分布（首版只有抖音也要预留结构）
- 主题分布
- 推荐优先看内容

### 7.4 页面三：知识库页（核心页）

布局：

- 顶部：平台视图切换
- 左侧：内容列表
- 右侧：知识卡片详情

#### 顶部平台视图切换

- 全部
- 抖音
- B站（灰态 / 即将支持）
- 小红书（灰态 / 即将支持）

#### 左侧显示

- 平台标识
- 标题
- 作者
- 收藏 / 同步时间
- 所属主题
- 关键词标签
- 是否已分析
- 是否值得回看

支持：

- 按平台过滤
- 按日期过滤
- 按主题过滤
- 搜索框
- 排序

#### 右侧显示

- 标题
- 作者
- 来源平台
- 收藏时间
- 原内容链接
- 主题分类
- 关键词
- 一句话摘要
- 详细总结
- 核心重点
- 作用 / 价值
- 是否值得回看
- 用户备注
- 完整转写（折叠）
- 平台扩展信息区

### 7.5 页面四：设置页

功能：

- 藏知账号信息
- 平台绑定管理
- AI 服务配置
- 转写服务配置
- 存储路径设置
- 日志查看
- 退出藏知
- 平台重新授权 / 解绑 / 手动同步

---

## 8. 单条知识卡片结构设计

### 8.1 设计原则

知识卡片必须采用：

**统一主结构 + 平台扩展字段**

这样做的原因是：

- 第一版只接抖音时足够简单
- 后续接 B站、小红书时不用重做整套卡片 UI
- 平台差异可通过扩展字段承接

### 8.2 简版卡片

用于快速浏览：

- 标题
- 作者
- 来源平台
- 收藏时间
- 主题分类
- 标签
- 一句话总结
- 核心重点（3 条以内）
- 是否值得回看
- 原内容链接

### 8.3 详细卡片

展开后展示：

- 这条内容讲了什么
- 核心观点
- 重点内容拆解
- 适合什么主题下归档
- 推荐标签
- 对用户的作用 / 价值
- 是否值得回看及原因
- 完整转写文本
- 平台扩展信息

### 8.4 推荐字段结构

```json
{
  "content_item_id": "",
  "title": "",
  "author_name": "",
  "author_id": "",
  "source_platform": "douyin",
  "platform_account_id": "",
  "favorited_at": "",
  "source_url": "",
  "cover_url": "",
  "duration_seconds": 0,
  "content_type": "video",
  "transcript_text": "",
  "cleaned_text": "",
  "summary_short": "",
  "summary_detailed": "",
  "key_points": [],
  "topic_category": "",
  "keywords": [],
  "suggested_tags": [],
  "recommended_to_review": true,
  "recommended_reason": "",
  "user_note": "",
  "analysis_status": "success",
  "analysis_error": "",
  "platform_extra": {},
  "created_at": "",
  "updated_at": ""
}
```

------

## 9. 当天总览设计

### 9.1 当天总览目标

让用户在 30 秒内知道：

- 今天同步了多少条内容
- 来自哪些平台（首版先预留）
- 哪类内容最多
- 哪几条优先看
- 整体信息密度如何

### 9.2 当天总览内容

1. 当天新增内容总数
2. 已分析数 / 失败数
3. 平台分布
4. 主题分布
5. TOP 主题
6. 推荐优先看内容 3-5 条

### 9.3 推荐逻辑

推荐优先级建议为：

- 更贴近用户长期目标
- 内容质量 / 信息密度高
- 可执行性强

推荐分数可设计为：

```text
推荐分 = 目标贴合度 * 0.5 + 信息密度 * 0.3 + 可执行性 * 0.2
```

------

## 10. 搜索设计

### 10.1 第一版搜索目标

优先支持：

- 搜摘要主题
- 搜关键词
- 搜平台来源
- 搜部分摘要内容

### 10.2 支持搜索的字段

1. topic_category
2. keywords
3. summary_short
4. key_points
5. suggested_tags
6. platform
7. author_name
8. title

### 10.3 第一版不优先做

- 完整全文检索增强版
- 语义向量搜索
- 多条件高级检索器

------

## 11. 技术方案

### 11.1 推荐技术路线

- 桌面端：Electron
- 前端：React + TypeScript + Vite
- UI：TailwindCSS + shadcn/ui
- 本地数据库：SQLite
- ORM：Prisma
- 状态管理：Zustand
- 主进程服务：Electron Main + Node.js 服务层
- 平台接入：Connector / Adapter 架构
- 第一版平台实现：DouyinConnector（基于 Playwright）
- 转写能力：在线 ASR / Whisper 类接口
- AI 总结：在线大模型 API
- 搜索：SQLite FTS5 或基础 LIKE 检索

### 11.2 推荐原因

1. 适合个人开发者
2. 社区成熟
3. 容易与浏览器自动化整合
4. 桌面端本地数据好管理
5. 后续扩展 Web 端容易复用前端代码
6. 便于平台接入逻辑在主进程侧统一管理

### 11.3 第一版不推荐的方案

- 原生桌面端：开发成本高
- 先做浏览器插件：抓取与登录态控制弱
- 纯 Web：本地缓存与平台登录态复用更受限
- 把所有平台接入逻辑直接写死在 UI 中

### 11.4 平台接入架构要求

技术方案必须满足：

- 平台接入实现与业务流程解耦
- 第一版只实现 DouyinConnector
- 上层同步、列表、详情、设置页依赖统一契约
- 后续新增 BilibiliConnector / XiaohongshuConnector 时，优先新增 connector，不重写主结构

------

## 12. 核心业务流程

### 12.1 主流程

1. 用户打开藏知桌面应用
2. 用户登录藏知
3. 系统记录并复用产品登录态
4. 用户进入首页
5. 用户绑定抖音平台
6. 系统记录并复用抖音平台授权态
7. 用户选择来源平台
8. 用户选择某一天
9. 系统获取该日收藏内容列表
10. 系统逐条解析内容基础信息
11. 优先读取字幕
12. 无字幕则提取音频转写
13. 清洗文本
14. 调用 AI 生成知识卡片
15. 自动分类与提取关键词
16. 写入本地数据库
17. 展示当天总览与内容列表
18. 用户点击任一内容查看右侧详细卡片
19. 用户可搜索历史卡片

### 12.2 数据处理链路

```text
藏知登录
-> 平台绑定
-> 选择来源平台
-> 获取平台收藏内容
-> 获取内容元数据
-> 获取字幕 / 提取音频
-> 转写文本
-> 文本清洗
-> LLM 摘要与结构化提取
-> 分类、标签、关键词
-> 存入 SQLite
-> 构建列表与搜索索引
-> 前端展示
```

------

## 13. 藏知登录与平台绑定方案

### 13.1 藏知登录

第一版推荐做法：

- 使用本地轻量会话方案
- 不强依赖真正云端账号系统
- 重点是明确“藏知主账号”与“平台账号”的区分

要求：

- 能创建本地用户身份
- 能持久化当前用户会话
- 能为后续平台绑定关系提供 user_id

### 13.2 平台绑定方式

第一版抖音绑定推荐做法：

- 使用 Playwright 打开抖音网页端
- 用户自己扫码登录
- 程序保存浏览器上下文 / cookie / storage state
- 后续复用平台授权态

### 13.3 风险说明

平台内容读取方式可能因平台前端结构、接口变化、登录校验策略而调整，因此实现时应采用：

- 页面结构适配层
- 抓取错误重试
- 授权失效检测
- 失败日志记录
- Connector 分层设计

------

## 14. 内容解析与摘要方案

### 14.1 解析优先级

第一版优先：

1. 获取内容基础信息
2. 获取字幕
3. 无字幕时做音频转写
4. 暂不做复杂画面理解

### 14.2 第一版内容基础信息

尽量获取：

- 平台内容 ID
- 标题 / 文案
- 作者昵称
- 作者 ID
- 原内容链接
- 封面
- 收藏时间
- 发布时间（可选）
- 时长
- 平台额外字段

### 14.3 转写策略

- 有字幕：直接取字幕
- 无字幕：抽取音频并调用在线 ASR

### 14.4 LLM 输出目标

输出：

- 一句话总结
- 详细总结
- 核心重点
- 主题分类
- 关键词
- 标签建议
- 是否值得回看
- 推荐原因
- 平台扩展信息补充（可选）

------

## 15. 数据库设计

### 15.1 技术选择

- SQLite
- Prisma ORM

### 15.2 表设计

#### users

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT,
  phone TEXT,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

#### platform_accounts

```sql
CREATE TABLE platform_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  platform_account_id TEXT,
  account_name TEXT,
  account_avatar TEXT,
  auth_status TEXT NOT NULL,
  auth_metadata_json TEXT,
  last_sync_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

#### sync_tasks

```sql
CREATE TABLE sync_tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  platform_account_id TEXT NOT NULL,
  sync_mode TEXT NOT NULL,
  sync_scope_value TEXT NOT NULL,
  status TEXT NOT NULL,
  total_count INTEGER DEFAULT 0,
  success_count INTEGER DEFAULT 0,
  failed_count INTEGER DEFAULT 0,
  error_message TEXT,
  warning_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

#### content_items

```sql
CREATE TABLE content_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  platform_account_id TEXT NOT NULL,
  platform_item_id TEXT NOT NULL,
  content_type TEXT NOT NULL,
  title TEXT,
  author_name TEXT,
  author_id TEXT,
  source_url TEXT,
  cover_url TEXT,
  duration_seconds INTEGER,
  published_at TEXT,
  favorited_at TEXT,
  raw_metadata_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

#### content_transcripts

```sql
CREATE TABLE content_transcripts (
  id TEXT PRIMARY KEY,
  content_item_id TEXT NOT NULL,
  transcript_source TEXT,
  transcript_text TEXT,
  cleaned_text TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

#### content_cards

```sql
CREATE TABLE content_cards (
  id TEXT PRIMARY KEY,
  content_item_id TEXT NOT NULL,
  summary_short TEXT,
  summary_detailed TEXT,
  key_points_json TEXT,
  topic_category TEXT,
  keywords_json TEXT,
  suggested_tags_json TEXT,
  recommended_to_review INTEGER DEFAULT 0,
  recommended_reason TEXT,
  user_note TEXT,
  analysis_status TEXT,
  analysis_error TEXT,
  platform_extra_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

#### app_settings

```sql
CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TEXT NOT NULL
);
```

### 15.3 唯一约束建议

建议加上：

- `platform + platform_account_id + platform_item_id` 唯一约束
- 避免平台内重复入库

------

## 16. 接口设计

### 16.1 Electron IPC / 本地服务接口建议

#### 藏知账号相关

- `app-auth/login`
- `app-auth/get-session`
- `app-auth/logout`

#### 平台相关

- `platforms/list`
- `platforms/connect`
- `platforms/disconnect`
- `platforms/reauthorize`
- `platforms/get-status`

#### 同步相关

- `sync/start`
- `sync/get-task-status`
- `sync/list-history`

#### 内容相关

- `content/list`
- `content/detail`
- `content/reanalyze`
- `content/update-note`

#### 搜索相关

- `search/cards`

#### 设置相关

- `settings/get`
- `settings/set`

### 16.2 同步接口结构建议

```ts
type StartSyncPayload = {
  userId: string;
  platform: "douyin";
  platformAccountId: string;
  syncMode: "by_date";
  syncScopeValue: string;
};
```

说明：

- 第一版虽然只有抖音
- 但接口不能命名成 `sync/start-douyin-by-date`
- 必须保留平台扩展位

------

## 17. 目录结构建议

```text
cangzhi-desktop/
├─ apps/
│  ├─ desktop/
│  │  ├─ electron/
│  │  │  ├─ main/
│  │  │  ├─ preload/
│  │  │  ├─ services/
│  │  │  ├─ auth/
│  │  │  ├─ sync/
│  │  │  └─ platforms/
│  │  ├─ renderer/
│  │  │  ├─ src/
│  │  │  │  ├─ components/
│  │  │  │  ├─ pages/
│  │  │  │  ├─ modules/
│  │  │  │  ├─ stores/
│  │  │  │  ├─ hooks/
│  │  │  │  ├─ lib/
│  │  │  │  ├─ routes/
│  │  │  │  └─ styles/
│  │  └─ package.json
├─ packages/
│  ├─ shared/
│  ├─ db/
│  ├─ ai/
│  ├─ transcript/
│  ├─ platforms/
│  │  ├─ douyin/
│  │  ├─ bilibili/
│  │  └─ xiaohongshu/
│  └─ utils/
├─ prisma/
│  ├─ schema.prisma
│  └─ migrations/
├─ scripts/
├─ docs/
├─ .env.example
├─ package.json
└─ README.md
```

### 17.1 当前代码迁移建议

如果当前已有：

- `videos/*`
- `auth/start-login`
- `sync/start-by-date`

这类命名，可采用以下迁移策略：

1. 先保留旧接口兼容层
2. 新代码优先使用中性命名
3. UI 优先切换到中性契约
4. 最后再做历史接口清理

------

## 18. AI 摘要与分类提示词设计

### 18.1 输出目标

LLM 输出必须结构化，方便直接入库，不要纯自然语言长文。

### 18.2 推荐输出格式

```json
{
  "summary_short": "",
  "summary_detailed": "",
  "key_points": [],
  "topic_category": "",
  "keywords": [],
  "suggested_tags": [],
  "recommended_to_review": true,
  "recommended_reason": "",
  "platform_extra": {}
}
```

### 18.3 分类限定值建议

第一版先固定枚举：

- AI
- 产品
- 创业
- 运营
- 技术
- 认知成长
- 工具资源
- 生活经验
- 其他

### 18.4 LLM 提示词模板

```text
你是一个内容知识提炼助手。

请根据提供的内容标题、作者信息、文本内容，输出结构化 JSON。
目标不是华丽表达，而是让用户快速理解内容讲了什么、重点是什么、应归入什么主题。

要求：
1. topic_category 必须从以下枚举中选择一个：
   AI、产品、创业、运营、技术、认知成长、工具资源、生活经验、其他
2. summary_short 控制在 1~2 句话
3. summary_detailed 尽量清晰说明内容逻辑
4. key_points 输出 3~5 条
5. keywords 输出 3~8 个
6. suggested_tags 输出 2~6 个
7. recommended_to_review 根据内容价值判断 true/false
8. recommended_reason 说明为什么值得或不值得回看
9. platform_extra 可选输出与来源平台相关的补充字段
10. 只输出 JSON，不要输出多余解释

输入信息：
标题：{title}
作者：{author_name}
来源平台：{platform}
内容文本：{cleaned_text}
```

------

## 19. 搜索实现方案

### 19.1 MVP 搜索方案

第一版建议先用 SQLite + 简单全文索引能力完成。

### 19.2 搜索字段拼接

将以下字段拼为 searchable_text：

- title
- author_name
- platform
- topic_category
- keywords
- suggested_tags
- summary_short
- summary_detailed
- key_points

------

## 20. 开发优先级

### 20.1 第一阶段：骨架搭建

1. 初始化 Electron + React 项目
2. 接入 SQLite + Prisma
3. 搭建基础 UI 框架
4. 建立四个核心页面
5. 建立藏知账号与平台账号的数据模型
6. 建立中性 IPC 契约

### 20.2 第二阶段：账号与平台管理

1. 完成藏知登录页
2. 完成藏知登录态保存
3. 完成平台列表与状态卡 UI
4. 完成设置页平台管理骨架
5. 完成 DouyinConnector 接入入口

### 20.3 第三阶段：抖音平台接入

1. 完成 Playwright 登录流程
2. 完成抖音扫码授权
3. 完成抖音 storage state 持久化
4. 完成收藏列表抓取
5. 完成按日期同步

### 20.4 第四阶段：解析与分析

1. 内容基础信息入库
2. 字幕候选提取
3. 音频转写兜底
4. 文本清洗
5. LLM 结构化输出
6. 自动分类与标签

### 20.5 第五阶段：前端展示

1. 首页平台状态卡
2. 来源平台选择器
3. 知识库顶部平台切换
4. 左侧列表
5. 右侧详情卡片
6. 搜索与筛选
7. 设置页平台管理

### 20.6 第六阶段：优化

1. 错误重试
2. 重复数据去重
3. 用户备注编辑
4. “值得回看”标记优化
5. 日志面板
6. 调试信息面板

------

## 21. 最小可行版本定义

### 21.1 MVP 必须完成的闭环

1. 能登录藏知
2. 能绑定抖音平台
3. 能读取某一天收藏内容
4. 能处理至少部分内容文本
5. 能生成结构化卡片
6. 能本地保存
7. 能列表浏览
8. 能按关键词 / 主题 / 平台筛选
9. 能在页面中体现多平台扩展预留

### 21.2 不达标情况

以下情况不能算完成 MVP：

- 只能抓到收藏列表但不能总结
- 只能总结但不能存储
- 只能存储但界面很难用
- 只能处理一条不能批量处理
- 只能展示不能搜索
- 仍然是“登录抖音”而不是“登录藏知 + 绑定平台”
- 页面和数据库被做成只能服务抖音的死结构

------

## 22. 风险点与规避方案

### 22.1 抖音页面结构变化

规避：

- 抓取逻辑模块化
- 页面选择器集中管理
- 失败日志记录
- 增加手动调试模式
- 使用 Connector 分层隔离平台变化

### 22.2 部分内容无字幕

规避：

- 优先字幕
- 音频转写作为兜底
- 结果允许人工修正

### 22.3 大模型输出不稳定

规避：

- 强约束 JSON 输出
- 固定主题枚举
- 输出后做 schema 校验
- 失败自动重试一次

### 22.4 批量处理速度慢

规避：

- 队列化处理
- 并发上限配置
- 先展示列表，再逐条补分析结果

### 22.5 账号与授权混淆

规避：

- 明确分离藏知登录与平台授权
- 单独维护产品会话与平台授权状态
- 设置页对平台状态显式展示

### 22.6 隐私与账号安全

规避：

- 登录态本地加密存储
- 平台授权信息本地安全存储
- 本地数据库路径可配置
- 提示用户仅个人使用

------

## 23. 商业化方向

### 23.1 潜在收费点

1. 高级 AI 总结模型
2. 更多历史同步量
3. 更多平台支持
4. 自动定时同步
5. 云同步
6. 导出高级格式
7. 高级搜索 / 语义搜索
8. 更高级的平台管理能力

### 23.2 免费版 / 付费版思路

免费版：

- 限定每日分析数量
- 基础模型
- 首版仅抖音内容源
- 基础搜索
- 基础平台管理

付费版：

- 更多分析额度
- 更强模型
- 历史批量回填
- 高级搜索
- 更多平台扩展
- 自动同步与更高级规则
- 导出增强能力

------

## 24. 后续演进路线

### 第二阶段

- 支持时间范围同步
- 支持手动修改标签 / 分类
- 支持定时同步
- 支持导出 Markdown
- 支持“值得回看”单独列表
- 支持更细平台状态管理

### 第三阶段

- 支持 B站接入
- 支持小红书接入
- 支持语义搜索
- 支持相似内容推荐
- 支持知识合集

### 第四阶段

- 做成个人内容知识中台
- 连接抖音、B站、小红书、公众号、网页收藏
- 形成统一“稍后学习”知识系统

------

## 25. 推荐技术结论

### 最推荐技术方向

方案 A（推荐）：

- Electron + React + TypeScript
- Connector / Adapter 平台接入层
- 第一版 DouyinConnector 基于 Playwright
- SQLite + Prisma
- 在线 ASR + 在线 LLM
- 本地知识库存储

推荐理由：

- 最适合个人开发者
- 最适合先做桌面端
- 最适合登录态复用
- 最适合快速做成真实可用产品
- 最适合后续多平台逐步接入

结论：

**藏知第一版优先使用 Electron，不建议为了“更先进”而切换到 Tauri；第一版优先完成抖音接入，但从第一天开始按多平台扩展架构设计。**

------

## 26. 多平台扩展约束（必须遵守）

1. 产品账号与平台账号必须分离
2. 第一版只实现 DouyinConnector
3. 所有上层接口按多平台抽象设计
4. 页面文案不得写死成“只能抖音登录”
5. 所有内容实体、同步任务、授权记录都要带平台标识
6. 知识库必须支持混合视图与平台视图切换预留
7. 设置页必须承接正式平台管理
8. 首页只提供快捷入口，不单独新增一级平台页
9. 未来接入 B站、小红书时，优先新增 Connector，不重写主结构
10. 第一版不要为了“假多平台”而加入大量无用复杂逻辑

------

## 27. 给 AI 编程工具的任务说明

你正在开发一个 Electron 桌面应用，产品名称为“藏知”。

核心目标：

1. 用户登录藏知
2. 在系统内绑定抖音平台
3. 读取指定日期的抖音收藏内容
4. 提取字幕或音频转写
5. 调用大模型生成结构化知识卡片
6. 本地保存到 SQLite
7. 界面为首页工作台、知识库、设置页
8. 知识库为左侧内容列表、右侧详细卡片
9. 支持按关键词、主题、平台进行筛选和搜索
10. 为后续 B站、小红书接入保留工程结构与页面能力

技术栈要求：

- Electron
- React
- TypeScript
- Vite
- TailwindCSS
- shadcn/ui
- SQLite
- Prisma
- Playwright

开发要求：

1. 先搭建完整项目目录
2. 先实现藏知登录与平台管理骨架
3. 再实现抖音接入与收藏列表抓取
4. 再实现单条内容分析流程
5. 再实现批量同步
6. 再实现知识库 UI
7. 再实现搜索与总览
8. 所有核心模块必须有清晰目录划分
9. 所有配置通过 `.env` 管理
10. 代码需可运行，不要只给半截示例
11. 第一版只落地抖音，但架构必须能自然扩展到 B站、小红书
