const { core, file, http, preferences, sidebar, utils, console: pluginConsole } = iina;
const helperSource = "const dgram = require(\"node:dgram\");\n\nconst SSDP_ADDRESS = \"239.255.255.250\";\nconst SSDP_PORT = 1900;\nconst SEARCH_REQUEST = [\n  \"M-SEARCH * HTTP/1.1\",\n  `HOST: ${SSDP_ADDRESS}:${SSDP_PORT}`,\n  'MAN: \"ssdp:discover\"',\n  \"MX: 2\",\n  \"ST: ssdp:all\",\n  \"\",\n  \"\",\n].join(\"\\r\\n\");\n\nfunction locationsFromMessage(message) {\n  const locations = [];\n  for (const header of message.toString().split(/\\r?\\n/)) {\n    const match = header.match(/^LOCATION:\\s*(\\S+)/i);\n    if (match) locations.push(match[1]);\n  }\n  return locations;\n}\n\nfunction discoverLocations(timeoutMs) {\n  return new Promise((resolve, reject) => {\n    const socket = dgram.createSocket({ type: \"udp4\", reuseAddr: true });\n    const locations = new Set();\n    let finished = false;\n    let bound = false;\n\n    const finish = (error) => {\n      if (finished) return;\n      finished = true;\n      clearTimeout(timer);\n      if (bound) {\n        socket.close();\n        bound = false;\n      }\n      if (error) reject(error);\n      else resolve([...locations]);\n    };\n\n    const timer = setTimeout(() => finish(), timeoutMs);\n    socket.on(\"error\", finish);\n    socket.on(\"message\", (message) => {\n      for (const location of locationsFromMessage(message)) locations.add(location);\n    });\n    socket.bind(0, \"0.0.0.0\", () => {\n      bound = true;\n      if (finished) {\n        socket.close();\n        bound = false;\n        return;\n      }\n      socket.send(SEARCH_REQUEST, SSDP_PORT, SSDP_ADDRESS, (error) => {\n        if (error) finish(error);\n      });\n    });\n  });\n}\n\nasync function main() {\n  const [command] = process.argv.slice(2);\n  let result;\n\n  if (command === \"discover\") {\n    result = await discoverLocations(3500);\n  } else if (command === \"self-test\") {\n    const assert = require(\"node:assert/strict\");\n    const locations = locationsFromMessage(\n      \"HTTP/1.1 200 OK\\r\\nLOCATION: http://192.168.1.10:8200/rootDesc.xml\\r\\nST: upnp:rootdevice\\r\\n\",\n    );\n    assert.deepEqual(locations, [\"http://192.168.1.10:8200/rootDesc.xml\"]);\n    result = { ok: true };\n  } else {\n    throw new Error(`Unknown helper command: ${command}`);\n  }\n\n  process.stdout.write(`${JSON.stringify(result)}\\n`);\n}\n\nmain().catch((error) => {\n  process.stderr.write(`${error.message || String(error)}\\n`);\n  process.exitCode = 1;\n});\n";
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
