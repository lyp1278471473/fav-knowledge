import fs from "node:fs/promises";
import path from "node:path";
import { Data, NtExecutable, NtExecutableResource, Resource } from "resedit";

const ROOT = process.cwd();
const RELEASE_DIR = path.join(ROOT, "release");
const ICON_PATH = path.join(RELEASE_DIR, ".icon-ico", "icon.ico");
const PACKAGE_JSON_PATH = path.join(ROOT, "package.json");
const VERSION_LANGS = [
  {
    lang: 1033,
    codepage: 1252
  },
  {
    lang: 1033,
    codepage: 1200
  },
  {
    lang: 2052,
    codepage: 1200
  }
];

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function loadExecutableTargets() {
  const packageJson = JSON.parse(await fs.readFile(PACKAGE_JSON_PATH, "utf8"));
  const productName = packageJson.productName ?? packageJson.name;
  const targets = [path.join(RELEASE_DIR, "win-unpacked", `${productName}.exe`)];

  if (await pathExists(RELEASE_DIR)) {
    const releaseEntries = await fs.readdir(RELEASE_DIR, { withFileTypes: true });

    for (const entry of releaseEntries) {
      if (!entry.isFile() || !entry.name.endsWith(".exe")) {
        continue;
      }

      if (/portable/i.test(entry.name)) {
        targets.push(path.join(RELEASE_DIR, entry.name));
      }
    }
  }

  return [...new Set(targets)];
}

async function patchExecutableIcon(executablePath, iconDataItems) {
  if (!(await pathExists(executablePath))) {
    return;
  }

  const executableBuffer = await fs.readFile(executablePath);
  const executable = NtExecutable.from(executableBuffer, { ignoreCert: true });
  const resources = NtExecutableResource.from(executable);
  const iconGroups = Resource.IconGroupEntry.fromEntries(resources.entries);

  if (iconGroups.length === 0) {
    Resource.IconGroupEntry.replaceIconsForResource(resources.entries, 101, 1033, iconDataItems);
  } else {
    for (const group of iconGroups) {
      Resource.IconGroupEntry.replaceIconsForResource(
        resources.entries,
        group.id,
        group.lang,
        iconDataItems
      );
    }
  }

  patchExecutableVersionInfo(executablePath, resources.entries);
  resources.outputResource(executable);
  await fs.writeFile(executablePath, Buffer.from(executable.generate()));
  console.log(`patched resources: ${path.relative(ROOT, executablePath)}`);
}

function patchExecutableVersionInfo(executablePath, entries) {
  const versionInfoList = Resource.VersionInfo.fromEntries(entries);
  const versionInfo =
    versionInfoList[0] ??
    Resource.VersionInfo.create({
      lang: VERSION_LANGS[0].lang,
      fixedInfo: {},
      strings: VERSION_LANGS.map((language) => ({
        ...language,
        values: {}
      }))
    });

  const fileName = path.basename(executablePath);
  const isPortable = /portable/i.test(fileName);
  const packageVersion = PACKAGE_METADATA.version ?? "0.1.0";
  const existingLanguages = [
    ...versionInfo.getAvailableLanguages(),
    ...versionInfo.getAllLanguagesForStringValues()
  ];
  const languageMap = new Map(
    [...existingLanguages, ...VERSION_LANGS].map((language) => [
      `${language.lang}-${language.codepage}`,
      language
    ])
  );
  const normalizedLanguages = [...languageMap.values()];

  versionInfo.lang = VERSION_LANGS[0].lang;
  versionInfo.replaceAvailableLanguages(normalizedLanguages);

  for (const language of normalizedLanguages) {
    versionInfo.removeAllStringValues(language, false);
  }

  for (const language of normalizedLanguages) {
    versionInfo.setFileVersion(packageVersion, language.lang);
    versionInfo.setProductVersion(packageVersion, language.lang);
    versionInfo.setStringValues(
      language,
      {
        CompanyName: "藏知",
        FileDescription: isPortable ? "藏知 Windows 便携版" : "藏知桌面知识库",
        FileVersion: packageVersion,
        InternalName: isPortable ? "cangzhi-portable" : "cangzhi",
        LegalCopyright: "Copyright © 2026 藏知",
        OriginalFilename: fileName,
        ProductName: "藏知",
        ProductVersion: packageVersion
      },
      true
    );
  }

  versionInfo.outputToResourceEntries(entries);
}

if (!(await pathExists(ICON_PATH))) {
  throw new Error(`Icon file not found: ${ICON_PATH}`);
}

const PACKAGE_METADATA = JSON.parse(await fs.readFile(PACKAGE_JSON_PATH, "utf8"));
const iconFile = Data.IconFile.from(await fs.readFile(ICON_PATH));
const iconDataItems = iconFile.icons.map((item) => item.data);
const executableTargets = await loadExecutableTargets();

for (const executablePath of executableTargets) {
  await patchExecutableIcon(executablePath, iconDataItems);
}
