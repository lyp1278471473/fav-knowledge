import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const INPUT_PATH = path.join(ROOT, "build", "icon.svg");
const OUTPUT_PATH = path.join(ROOT, "build", "icon.png");
const SIZE = 512;
const CHANNELS = ["msedge", "chrome"];

async function launchBrowser() {
  const errors = [];

  for (const channel of CHANNELS) {
    try {
      return await chromium.launch({
        channel,
        headless: true
      });
    } catch (error) {
      errors.push(`${channel}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  try {
    return await chromium.launch({
      headless: true
    });
  } catch (error) {
    errors.push(`bundled: ${error instanceof Error ? error.message : String(error)}`);
  }

  throw new Error(`Unable to launch a browser for icon generation.\n${errors.join("\n")}`);
}

const svg = await fs.readFile(INPUT_PATH, "utf8");
const browser = await launchBrowser();

try {
  const page = await browser.newPage({
    viewport: {
      width: SIZE,
      height: SIZE
    },
    deviceScaleFactor: 1
  });

  await page.setContent(
    [
      "<!doctype html>",
      "<html>",
      "<head>",
      "<meta charset='utf-8' />",
      "<style>",
      "html, body { margin: 0; width: 100%; height: 100%; background: transparent; overflow: hidden; }",
      "body > svg { display: block; width: 100%; height: 100%; }",
      "</style>",
      "</head>",
      "<body>",
      svg,
      "</body>",
      "</html>"
    ].join(""),
    { waitUntil: "load" }
  );

  await page.screenshot({
    path: OUTPUT_PATH,
    omitBackground: true
  });
} finally {
  await browser.close();
}
