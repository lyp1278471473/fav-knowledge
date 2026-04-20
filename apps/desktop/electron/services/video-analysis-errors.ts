export type VideoAnalysisErrorCode =
  | "missing_api_key"
  | "missing_ffmpeg"
  | "video_download_failed"
  | "vision_failed"
  | "deep_analysis_failed"
  | "missing_markdown_analysis"
  | "missing_obsidian_export_dir"
  | "markdown_export_failed";

export class VideoAnalysisError extends Error {
  constructor(
    public readonly code: VideoAnalysisErrorCode,
    message: string,
    public readonly details?: string
  ) {
    super(details ? `${message}（${details}）` : message);
    this.name = "VideoAnalysisError";
  }
}

export function toVideoAnalysisMessage(error: unknown) {
  if (error instanceof VideoAnalysisError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "视频理解过程中出现了未预期错误。";
}
