import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import type { ExtractedFrame } from "./video-frame-service";

interface ScoredFrame extends ExtractedFrame {
  byteSize: number;
}

export class FrameSelectionService {
  async selectFrames(frames: ExtractedFrame[], desiredCount: number): Promise<ExtractedFrame[]> {
    const uniqueFrames: ScoredFrame[] = [];
    const seenHashes = new Set<string>();

    for (const frame of frames) {
      const buffer = await fs.readFile(frame.filePath);

      if (buffer.byteLength < 12 * 1024) {
        continue;
      }

      const hash = createHash("sha1").update(buffer).digest("hex");

      if (seenHashes.has(hash)) {
        continue;
      }

      seenHashes.add(hash);
      uniqueFrames.push({
        ...frame,
        byteSize: buffer.byteLength
      });
    }

    if (uniqueFrames.length === 0) {
      return frames.slice(0, Math.max(desiredCount, 1));
    }

    if (uniqueFrames.length <= desiredCount) {
      return uniqueFrames;
    }

    const bucketSize = uniqueFrames.length / desiredCount;
    const selectedFrames: ScoredFrame[] = [];
    const usedIndexes = new Set<number>();

    for (let bucketIndex = 0; bucketIndex < desiredCount; bucketIndex += 1) {
      const start = Math.floor(bucketIndex * bucketSize);
      const end = Math.max(start + 1, Math.floor((bucketIndex + 1) * bucketSize));
      const candidates = uniqueFrames.slice(start, end);

      if (candidates.length === 0) {
        continue;
      }

      const bestCandidate = [...candidates].sort(
        (left, right) =>
          right.byteSize - left.byteSize || left.timestampMs - right.timestampMs
      )[0];
      const uniqueIndex = uniqueFrames.findIndex((item) => item.filePath === bestCandidate.filePath);

      if (uniqueIndex >= 0 && !usedIndexes.has(uniqueIndex)) {
        usedIndexes.add(uniqueIndex);
        selectedFrames.push(bestCandidate);
      }
    }

    return selectedFrames.sort((left, right) => left.timestampMs - right.timestampMs);
  }
}
