# 视频理解真实样本清单

这份清单用于验证“手动重分析 -> 抽帧 -> 画面理解 -> 深度总结 -> 导出 Markdown”整条链路。

## 当前样本

- 纯口播 / PPT：`7629689515577265414`
  标题关键词：`斯坦福最新AI报告`
  预期：`videoType=opinion`，不强行生成步骤，能导出关键截图与 OCR。

- 网站录屏：`7629535979778444559`
  标题关键词：`CC+Obsidian自动做自媒体选题库`
  预期：`videoType=screencast`，能生成步骤、关键截图与 Markdown。

- 产品展示 / 工具开箱近似样本：`7628905286358601010`
  标题关键词：`免费开源`
  预期：有亮点总结、关键截图，步骤可有可无。

- 混剪 / 盘点：`7607119945910013218`
  标题关键词：`盘点一周AI大事`
  预期：`videoType=montage`，不硬凑步骤，重点输出关键演示点与截图。

## 运行方式

先初始化本地后端并补齐 schema：

```powershell
node output/tmp/verify-real/electron/scripts/init-local-backend.js
```

验证全部真实样本：

```powershell
node output/tmp/verify-real/electron/scripts/verify-video-analysis-real-samples.js
```

只验证某一类样本：

```powershell
node output/tmp/verify-real/electron/scripts/verify-video-analysis-real-samples.js screencast
node output/tmp/verify-real/electron/scripts/verify-video-analysis-real-samples.js opinion
node output/tmp/verify-real/electron/scripts/verify-video-analysis-real-samples.js product
node output/tmp/verify-real/electron/scripts/verify-video-analysis-real-samples.js montage
```
