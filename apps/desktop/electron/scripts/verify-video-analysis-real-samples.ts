import fs from "node:fs/promises";
import path from "node:path";
import { LocalBackendService } from "../services/local-backend";

type SampleKind = "opinion" | "screencast" | "product" | "montage";

interface SampleSpec {
  id: string;
  label: string;
  kind: SampleKind;
  expectedTitle: string;
}

const SAMPLE_SPECS: SampleSpec[] = [
  {
    id: "7629689515577265414",
    label: "纯口播 / PPT",
    kind: "opinion",
    expectedTitle: "斯坦福最新AI报告"
  },
  {
    id: "7629535979778444559",
    label: "网站录屏",
    kind: "screencast",
    expectedTitle: "Obsidian"
  },
  {
    id: "7628905286358601010",
    label: "产品展示 / 工具开箱近似样本",
    kind: "product",
    expectedTitle: "免费开源"
  },
  {
    id: "7607119945910013218",
    label: "混剪 / 盘点",
    kind: "montage",
    expectedTitle: "盘点一周AI大事"
  }
];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function summarizeMarkdown(markdown: string) {
  return markdown
    .split(/\r?\n/)
    .slice(0, 16)
    .join("\n");
}

async function verifySingleSample(
  backend: LocalBackendService,
  sample: SampleSpec,
  exportRoot: string
) {
  const detailBefore = await backend.getContentDetail(sample.id);
  assert(detailBefore, `Sample not found: ${sample.id}`);
  assert(
    detailBefore.title.includes(sample.expectedTitle),
    `Sample title mismatch for ${sample.label}: ${detailBefore.title}`
  );

  console.log(`\n[run] ${sample.label} -> ${detailBefore.title}`);

  const analyzed = await backend.reanalyzeContent(sample.id, {
    preset: "fast",
    includeScreenshots: true,
    exportMarkdown: false
  });
  assert(analyzed, `Reanalyze returned null for ${sample.label}`);
  assert(analyzed.analysisStatus === "success", `${sample.label} was not successful`);
  assert(analyzed.deepAnalysisAvailable, `${sample.label} did not produce deep analysis`);
  assert((analyzed.keyScreenshots?.length ?? 0) > 0, `${sample.label} missing screenshots`);

  if (sample.kind === "screencast") {
    assert((analyzed.steps?.length ?? 0) > 0, `${sample.label} should produce steps`);
  }

  if (sample.kind === "opinion") {
    assert((analyzed.steps?.length ?? 0) === 0, `${sample.label} should not force steps`);
  }

  if (sample.kind === "montage") {
    assert((analyzed.steps?.length ?? 0) <= 1, `${sample.label} should not force many steps`);
  }

  const exported = await backend.exportContentMarkdown(sample.id);
  assert(exported?.markdownExportPath, `${sample.label} did not export markdown`);

  const markdown = await fs.readFile(exported.markdownExportPath, "utf8");
  const attachmentDir = path.join(path.dirname(exported.markdownExportPath), "attachments");
  const attachments = await fs.readdir(attachmentDir);
  assert(attachments.length > 0, `${sample.label} did not export attachments`);
  assert(markdown.startsWith("---\n"), `${sample.label} markdown missing frontmatter`);
  assert(markdown.includes("## 可复用价值"), `${sample.label} markdown missing value section`);
  assert(markdown.includes("## 建议回看"), `${sample.label} markdown missing review section`);

  if (sample.kind === "screencast") {
    assert(markdown.includes("## 操作步骤"), `${sample.label} markdown missing steps section`);
  }

  console.log(
    JSON.stringify(
      {
        label: sample.label,
        title: exported.title,
        videoType: exported.videoType,
        stepCount: exported.steps?.length ?? 0,
        screenshotCount: exported.keyScreenshots?.length ?? 0,
        markdownExportPath: exported.markdownExportPath,
        markdownPreview: summarizeMarkdown(markdown)
      },
      null,
      2
    )
  );

  return {
    markdownPath: exported.markdownExportPath,
    markdown
  };
}

async function main() {
  const storageRoot = path.resolve(process.cwd(), "data");
  const exportRoot = path.resolve(process.cwd(), "output", "video-analysis-markdown");
  const backend = new LocalBackendService(storageRoot);
  const requestedSamples = process.argv.slice(2);

  try {
    await backend.init();
    await fs.mkdir(exportRoot, { recursive: true });
    await backend.setSetting({
      groupId: "video-analysis",
      key: "obsidian_export_dir",
      value: exportRoot
    });

    const samples =
      requestedSamples.length > 0
        ? SAMPLE_SPECS.filter(
            (sample) =>
              requestedSamples.includes(sample.id) || requestedSamples.includes(sample.kind)
          )
        : SAMPLE_SPECS;

    assert(samples.length > 0, "No matching samples requested.");

    for (const sample of samples) {
      await verifySingleSample(backend, sample, exportRoot);
    }
  } finally {
    await backend.dispose();
  }
}

void main();
