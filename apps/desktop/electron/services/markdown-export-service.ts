import fs from "node:fs/promises";
import path from "node:path";
import type { ContentInsight, DeepAnalysisResult, VideoScreenshot } from "../../shared/contracts";
import { VideoAnalysisError } from "./video-analysis-errors";

export interface MarkdownExportResult {
  markdownPath: string;
}

function normalizeText(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

function sanitizeFileName(value: string) {
  const normalized = normalizeText(value)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return normalized || "video-note";
}

function formatTimestamp(timestampMs: number) {
  const totalSeconds = Math.max(0, Math.floor(timestampMs / 1000));
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function toYamlList(values: string[]) {
  return values.map((value) => `  - "${value.replace(/"/g, '\\"')}"`);
}

export class MarkdownExportService {
  async exportVideoNote(
    content: ContentInsight,
    analysis: DeepAnalysisResult,
    obsidianExportDir: string
  ): Promise<MarkdownExportResult> {
    const resolvedExportDir = normalizeText(obsidianExportDir);

    if (!resolvedExportDir) {
      throw new VideoAnalysisError(
        "missing_obsidian_export_dir",
        "未配置 Obsidian 导出目录，请先在设置页填写 obsidian_export_dir。"
      );
    }

    const noteDir = path.join(
      resolvedExportDir,
      `${sanitizeFileName(content.title).slice(0, 48)}-${content.id}`
    );
    const attachmentDir = path.join(noteDir, "attachments");
    await fs.mkdir(attachmentDir, { recursive: true });

    const screenshots = await this.copyScreenshots(analysis.keyScreenshots, attachmentDir);
    const markdownPath = path.join(noteDir, "note.md");
    const markdown = this.renderMarkdown(content, analysis, screenshots);

    await fs.writeFile(markdownPath, markdown, "utf8");

    return {
      markdownPath
    };
  }

  private async copyScreenshots(screenshots: VideoScreenshot[], attachmentDir: string) {
    const copiedScreenshots: Array<VideoScreenshot & { attachmentFileName: string }> = [];

    for (const [index, screenshot] of screenshots.entries()) {
      try {
        await fs.access(screenshot.imagePath);
      } catch {
        throw new VideoAnalysisError(
          "markdown_export_failed",
          "导出 Markdown 失败，关键截图文件不存在，请先重新分析当前视频。",
          screenshot.imagePath
        );
      }

      const attachmentFileName = `shot-${String(index + 1).padStart(2, "0")}.jpg`;
      await fs.copyFile(screenshot.imagePath, path.join(attachmentDir, attachmentFileName));
      copiedScreenshots.push({
        ...screenshot,
        attachmentFileName
      });
    }

    return copiedScreenshots;
  }

  private renderMarkdown(
    content: ContentInsight,
    analysis: DeepAnalysisResult,
    screenshots: Array<VideoScreenshot & { attachmentFileName: string }>
  ) {
    const frontmatter = [
      "---",
      `title: "${content.title.replace(/"/g, '\\"')}"`,
      `author: "${content.authorName.replace(/"/g, '\\"')}"`,
      `video_type: "${this.getVideoTypeLabel(analysis.videoType)}"`,
      `favorited_at: "${content.favoritedAt}"`,
      `source_url: "${content.sourceUrl.replace(/"/g, '\\"')}"`,
      "tags:",
      ...toYamlList(analysis.suggestedTags),
      "---",
      ""
    ];

    const headerLines = [
      `# ${content.title}`,
      "",
      `- 作者：${content.authorName}`,
      `- 视频类型：${this.getVideoTypeLabel(analysis.videoType)}`,
      `- 收藏时间：${content.favoritedAt}`,
      `- 原链接：[查看原视频](${content.sourceUrl})`
    ];
    const bodyLines = [
      "",
      "## 速览",
      "",
      analysis.summaryShort,
      "",
      "## 详细总结",
      "",
      analysis.summaryDetailed,
      "",
      analysis.videoType === "unboxing" ? "## 亮点与结论" : "## 核心要点",
      "",
      ...analysis.keyPoints.map((item) => `- ${item}`),
      "",
      analysis.videoType === "demo" || analysis.videoType === "screencast"
        ? "## 操作步骤"
        : analysis.videoType === "montage"
          ? "## 关键演示点"
          : "## 可复用结论",
      ""
    ];

    if (analysis.steps.length > 0) {
      bodyLines.push(
        ...analysis.steps.map(
          (step, index) =>
            `${index + 1}. [${formatTimestamp(step.timestampMs)}] ${step.title}\n${step.description || "补充描述待完善"}`
        ),
        ""
      );
    } else {
      bodyLines.push(`- ${analysis.valueSummary}`, "");
    }

    bodyLines.push("## 可复用价值", "");
    bodyLines.push(analysis.valueSummary, "", "## 建议回看", "", analysis.recommendedReason, "");

    bodyLines.push("## 标签", "");
    bodyLines.push(...analysis.suggestedTags.map((tag) => `- ${tag}`), "");

    if (screenshots.length > 0) {
      bodyLines.push("## 关键截图", "");
      bodyLines.push(
        ...screenshots.flatMap((screenshot) => [
          `### ${formatTimestamp(screenshot.timestampMs)} ${screenshot.description}`,
          "",
          `![[attachments/${screenshot.attachmentFileName}]]`,
          "",
          screenshot.visibleText ? `- OCR：${screenshot.visibleText}` : "- OCR：无明显文字",
          `- 画面说明：${screenshot.description}`,
          `- 帧类型：${screenshot.frameType}`,
          ""
        ])
      );
    }

    return [...frontmatter, ...headerLines, ...bodyLines].join("\n").trimEnd() + "\n";
  }

  private getVideoTypeLabel(videoType: DeepAnalysisResult["videoType"]) {
    switch (videoType) {
      case "demo":
        return "演示型";
      case "screencast":
        return "录屏型";
      case "unboxing":
        return "开箱型";
      case "montage":
        return "混剪型";
      default:
        return "观点型";
    }
  }
}
