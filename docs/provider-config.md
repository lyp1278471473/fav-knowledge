# Provider 配置方案

## 目标

把系统拆成 3 类独立能力：

- 转写：`transcript_*`
- 视觉理解：`vision_*`
- 结构化总结：`analysis_*`

这样现在可以继续用 GPT，后续切到火山或其他 OpenAI 兼容网关时，只需要改配置，不需要改主流程。

## 当前支持

当前实现支持的 provider 类型只有一种：

- `openai_compatible`

这里的意思不是“只能用 OpenAI 官方”，而是“接口协议兼容 OpenAI”。

所以如果你要接火山引擎，只要它对应能力的网关兼容：

- `/audio/transcriptions`
- `/responses`

就可以把 provider 继续设成 `openai_compatible`，只改 `api_base / api_key / model`。

## 配置项

### 转写

- `transcript_provider`
- `transcript_api_base`
- `transcript_api_key`
- `transcript_model`
- `transcript_strategy`

推荐：

```env
transcript_provider=openai_compatible
transcript_api_base=https://api.openai.com/v1
transcript_api_key=***
transcript_model=whisper-1
transcript_strategy=subtitle-first
```

### 视觉理解

- `vision_provider`
- `vision_api_base`
- `vision_api_key`
- `vision_fast_model`
- `vision_quality_model`

推荐：

```env
vision_provider=openai_compatible
vision_api_base=https://api.openai.com/v1
vision_api_key=***
vision_fast_model=gpt-5.4
vision_quality_model=gpt-5.4
```

### 结构化总结

- `analysis_provider`
- `analysis_api_base`
- `analysis_api_key`
- `analysis_model`

推荐：

```env
analysis_provider=openai_compatible
analysis_api_base=https://api.openai.com/v1
analysis_api_key=***
analysis_model=gpt-5.4
```

## 火山引擎怎么填

如果火山引擎对应能力提供 OpenAI 兼容网关，那么配置方式是：

```env
transcript_provider=openai_compatible
transcript_api_base=<火山转写兼容网关>
transcript_api_key=<火山 key>
transcript_model=<火山转写模型名>

vision_provider=openai_compatible
vision_api_base=<火山视觉兼容网关>
vision_api_key=<火山 key>
vision_fast_model=<火山视觉模型名>
vision_quality_model=<火山视觉模型名>

analysis_provider=openai_compatible
analysis_api_base=<火山总结兼容网关>
analysis_api_key=<火山 key>
analysis_model=<火山总结模型名>
```

注意：

- 火山是否可用，关键不在“是不是国内厂商”，而在“该能力是否兼容当前协议”。
- 转写要求兼容 `/audio/transcriptions`
- 视觉和总结要求兼容 `/responses`
- 视觉理解还要求支持图片输入和稳定 JSON 输出

## 回退规则

为了兼容旧配置，当前代码会自动回退：

- 转写：
  - 新字段优先：`transcript_*`
  - 旧字段回退：`whisper_provider`、`llm_api_base`、`openai_api_key`

- 总结：
  - 新字段优先：`analysis_*`
  - 旧字段回退：`llm_model`、`llm_api_base`、`openai_api_key`

- 视觉：
  - 新字段优先：`vision_*`
  - 旧字段回退：`video_analysis_fast_model`、`video_analysis_quality_model`、`analysis_*`、`llm_api_base`、`openai_api_key`

## 推荐落地组合

### 方案 A：现在最稳

- 转写：独立 ASR / Whisper 兼容模型
- 视觉：`gpt-5.4`
- 总结：`gpt-5.4`

### 方案 B：逐步切火山

- 第一步：只切 `transcript_*`
- 第二步：再切 `analysis_*`
- 第三步：最后切 `vision_*`

原因：

- 转写最容易替换
- 总结次之
- 视觉最挑兼容性，最后切最稳
