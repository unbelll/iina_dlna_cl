const { core, file, http, preferences, sidebar, utils, console: pluginConsole } = iina;
const helperSource = __DLNA_HELPER_SOURCE__;
const helperPath = utils.resolvePath("@data/dlna-helper.js");
const { browse, connectManual, discover, formatError } = require("./dlna-http.js");
const { findNodeBinary } = require("./node-runtime.js");

sidebar.loadFile("ui/index.html");

async function runHelper(command) {
  const node = findNodeBinary(utils, preferences);
  if (!node.path) throw new Error(node.error);
  file.write("@data/dlna-helper.js", helperSource);
  const result = await utils.exec(node.path, [
    helperPath,
    command,
  ]);

  if (result.status !== 0) {
    throw new Error(result.stderr || `DLNA helper exited with status ${result.status}`);
  }

  return JSON.parse(result.stdout);
}

function reportCapabilities() {
  const node = findNodeBinary(utils, preferences);
  sidebar.postMessage("capabilities", {
    automaticDiscovery: Boolean(node.path),
    nodeError: node.error,
    nodePath: node.path || "",
    serverIP: preferences.get("serverIP") || "",
  });
}

function saveServerIP(ip) {
  preferences.set("serverIP", typeof ip === "string" ? ip.trim() : "");
  preferences.sync();
}

function reportError(error) {
  const message = formatError(error);
  pluginConsole.log(`DLNA: ${message}`);
  sidebar.postMessage("error", message);
}

sidebar.onMessage("ready", reportCapabilities);

sidebar.onMessage("save-server-ip", (ip) => {
  try {
    saveServerIP(ip);
  } catch (error) {
    reportError(error);
  }
});

sidebar.onMessage("save-settings", ({ nodePath }) => {
  try {
    preferences.set("nodePath", typeof nodePath === "string" ? nodePath.trim() : "");
    preferences.sync();
    sidebar.postMessage("settings-saved");
    reportCapabilities();
  } catch (error) {
    reportError(error);
  }
});

sidebar.onMessage("discover", async () => {
  sidebar.postMessage("status", "Searching the local network…");
  try {
    const locations = await runHelper("discover");
    const result = await discover(http, locations);
    sidebar.postMessage("servers", result);
  } catch (error) {
    reportError(error);
  }
});

sidebar.onMessage("manual-connect", async (ip) => {
  sidebar.postMessage("status", "Checking common DLNA endpoints…");
  try {
    saveServerIP(ip);
    const server = await connectManual(http, ip);
    sidebar.postMessage("servers", { servers: [server], warnings: [] });
  } catch (error) {
    reportError(error);
  }
});

sidebar.onMessage("browse", async (request) => {
  sidebar.postMessage("status", "Loading media…");
  try {
    const result = await browse(utils, request);
    sidebar.postMessage("items", result);
  } catch (error) {
    reportError(error);
  }
});

sidebar.onMessage("play", (url) => {
  try {
    if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
      throw new Error("Only HTTP and HTTPS media URLs are supported.");
    }
    core.open(url);
  } catch (error) {
    reportError(error);
  }
});
