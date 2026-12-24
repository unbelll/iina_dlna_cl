import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const cli = process.env.IINA_PLUGIN_CLI || "/Applications/IINA.app/Contents/MacOS/iina-plugin";
if (!existsSync(cli)) {
  throw new Error(`IINA plugin CLI was not found at ${cli}. Set IINA_PLUGIN_CLI to its path.`);
}

execFileSync(cli, ["link", "dist/iina-dlna.iinaplugin"], { stdio: "inherit" });
