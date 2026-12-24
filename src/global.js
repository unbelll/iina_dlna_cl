const { file, global, http, menu, preferences, standaloneWindow, utils, console: pluginConsole } = iina;
const helperSource = __DLNA_HELPER_SOURCE__;
const helperPath = utils.resolvePath("@data/dlna-helper.js");
const { browse, connectManual, discover, formatError } = require("./dlna-http.js");
const { findNodeBinary } = require("./node-runtime.js");

standaloneWindow.setProperty({
  title: "DLNA Browser",
  resizable: true,
});
standaloneWindow.loadFile("ui/index.html");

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
  standaloneWindow.postMessage("capabilities", {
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
  standaloneWindow.postMessage("error", message);
}

menu.addItem(menu.item("Open DLNA Browser", () => standaloneWindow.open()));

standaloneWindow.onMessage("ready", reportCapabilities);

standaloneWindow.onMessage("save-server-ip", (ip) => {
  try {
    saveServerIP(ip);
  } catch (error) {
    reportError(error);
  }
});

standaloneWindow.onMessage("save-settings", ({ nodePath }) => {
  try {
    preferences.set("nodePath", typeof nodePath === "string" ? nodePath.trim() : "");
    preferences.sync();
    standaloneWindow.postMessage("settings-saved");
    reportCapabilities();
  } catch (error) {
    reportError(error);
  }
});

standaloneWindow.onMessage("discover", async () => {
  standaloneWindow.postMessage("status", "Searching the local network…");
  try {
    const locations = await runHelper("discover");
    const result = await discover(http, locations);
    standaloneWindow.postMessage("servers", result);
  } catch (error) {
    reportError(error);
  }
});

standaloneWindow.onMessage("manual-connect", async (ip) => {
  standaloneWindow.postMessage("status", "Checking common DLNA endpoints…");
  try {
    saveServerIP(ip);
    const server = await connectManual(http, ip);
    standaloneWindow.postMessage("servers", { servers: [server], warnings: [] });
  } catch (error) {
    reportError(error);
  }
});

standaloneWindow.onMessage("browse", async (request) => {
  standaloneWindow.postMessage("status", "Loading media…");
  try {
    const result = await browse(utils, request);
    standaloneWindow.postMessage("items", result);
  } catch (error) {
    reportError(error);
  }
});

standaloneWindow.onMessage("play", (url) => {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
    reportError(new Error("Only HTTP and HTTPS media URLs are supported."));
    return;
  }

  try {
    global.createPlayerInstance({ url });
  } catch (error) {
    reportError(error);
  }
});
