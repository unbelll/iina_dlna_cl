import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const pluginDir = path.join(dist, "iina-dlna.iinaplugin");
const packRequested = process.argv.includes("--pack");

rmSync(dist, { recursive: true, force: true });
mkdirSync(path.join(pluginDir, "ui"), { recursive: true });
mkdirSync(path.join(root, "ui"), { recursive: true });

const mainTemplate = readFileSync(path.join(root, "src/main.js"), "utf8");
const globalTemplate = readFileSync(path.join(root, "src/global.js"), "utf8");
const helperSource = readFileSync(path.join(root, "src/dlna-helper.js"), "utf8");
const embedHelper = (template) =>
  template.replace("__DLNA_HELPER_SOURCE__", () => JSON.stringify(helperSource));
const main = embedHelper(mainTemplate);
const globalEntry = embedHelper(globalTemplate);
const uiPath = path.join(root, "src/ui/index.html");
const clientModules = ["dlna-http.js", "node-runtime.js"];
const preferencesPath = path.join(root, "src/preferences.html");

writeFileSync(path.join(root, "main.js"), main);
writeFileSync(path.join(root, "global.js"), globalEntry);
copyFileSync(uiPath, path.join(root, "ui/index.html"));
for (const moduleName of clientModules) {
  copyFileSync(path.join(root, "src", moduleName), path.join(root, moduleName));
}
copyFileSync(preferencesPath, path.join(root, "preferences.html"));
writeFileSync(path.join(pluginDir, "main.js"), main);
writeFileSync(path.join(pluginDir, "global.js"), globalEntry);
copyFileSync(path.join(root, "Info.json"), path.join(pluginDir, "Info.json"));
copyFileSync(uiPath, path.join(pluginDir, "ui/index.html"));
for (const moduleName of clientModules) {
  copyFileSync(path.join(root, "src", moduleName), path.join(pluginDir, moduleName));
}
copyFileSync(preferencesPath, path.join(pluginDir, "preferences.html"));

if (main.includes("__DLNA_HELPER_SOURCE__") || globalEntry.includes("__DLNA_HELPER_SOURCE__")) {
  throw new Error("Failed to embed the DLNA helper source.");
}
execFileSync(process.execPath, ["--check", path.join(root, "main.js")], { stdio: "inherit" });
execFileSync(process.execPath, ["--check", path.join(root, "global.js")], { stdio: "inherit" });

if (packRequested) {
  const zip = "/usr/bin/zip";
  if (!existsSync(zip)) {
    throw new Error("The macOS zip utility was not found at /usr/bin/zip.");
  }
  const archive = path.join(dist, "iina-dlna.iinaplgz");
  execFileSync(zip, ["-r", "-X", archive, "."], { cwd: pluginDir, stdio: "inherit" });
}

console.log(`Built plugin folder: ${path.relative(root, pluginDir)}`);
if (packRequested) console.log(`Packed plugin: ${path.relative(root, path.join(dist, "iina-dlna.iinaplgz"))}`);
