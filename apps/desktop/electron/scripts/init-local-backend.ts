import path from "node:path";
import { LocalBackendService } from "../services/local-backend";

async function main() {
  const storageRoot = path.resolve(process.cwd(), "data");
  const backend = new LocalBackendService(storageRoot);

  try {
    await backend.init();
    console.log(`Backend initialized at ${storageRoot}`);
  } finally {
    await backend.dispose();
  }
}

void main();
