const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

test("plugin webview script parses", () => {
  const html = fs.readFileSync("src/ui/index.html", "utf8");
  const match = html.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(match, "expected an inline webview script");
  assert.doesNotThrow(() => new vm.Script(match[1]));
});

test("manual IP is restored and Back returns from folders to the server list", () => {
  const html = fs.readFileSync("src/ui/index.html", "utf8");
  const script = html.match(/<script>([\s\S]*?)<\/script>/i)[1];
  const messages = {};
  const posted = [];
  const elements = new Map();
  class Element {
    constructor() {
      this.children = [];
      this.handlers = {};
      this.hidden = false;
      this.textContent = "";
      this.value = "";
    }

    addEventListener(name, handler) {
      this.handlers[name] = handler;
    }

    append(...children) {
      this.children.push(...children);
    }

    replaceChildren(...children) {
      this.children = children;
    }

    click() {
      this.handlers.click();
    }
  }

  const document = {
    getElementById(id) {
      if (!elements.has(id)) {
        const element = new Element();
        element.hidden = id === "settings-panel" || id === "folder-navigation";
        elements.set(id, element);
      }
      return elements.get(id);
    },
    createElement() {
      return new Element();
    },
  };
  const window = {
    iina: {
      onMessage(name, handler) {
        messages[name] = handler;
      },
      postMessage(name, data) {
        posted.push({ name, data });
      },
    },
  };

  vm.runInNewContext(script, { document, window });
  messages.capabilities({
    automaticDiscovery: true,
    nodeError: "",
    nodePath: "/usr/local/bin/node",
    serverIP: "192.168.1.20",
  });
  const serverIp = document.getElementById("server-ip");
  assert.equal(serverIp.value, "192.168.1.20");
  serverIp.value = "192.168.1.21";
  serverIp.handlers.change();
  assert.equal(posted.at(-1).name, "save-server-ip");
  assert.equal(posted.at(-1).data, "192.168.1.21");

  const serversList = document.getElementById("servers");
  messages.servers({
    servers: [{
      name: "NAS",
      controlURL: "http://192.168.1.20:8200/ctl/ContentDir",
      serviceType: "urn:schemas-upnp-org:service:ContentDirectory:1",
    }],
    warnings: [],
  });
  serversList.children[0].children[0].children[1].click();
  assert.equal(document.getElementById("back").textContent, "Back to servers");

  messages.items({
    objectId: "0",
    items: [{ id: "movies", title: "Movies", isContainer: true }],
  });
  document.getElementById("items").children[0].children[0].children[1].click();
  assert.equal(document.getElementById("back").textContent, "Back to parent folder");

  document.getElementById("back").click();
  assert.equal(posted.filter((message) => message.name === "browse").at(-1).data.objectId, "0");
  assert.equal(document.getElementById("back").textContent, "Back to servers");

  document.getElementById("back").click();
  assert.equal(document.getElementById("folder-navigation").hidden, true);
  assert.equal(serversList.hidden, false);

  const settingsToggle = document.getElementById("settings-toggle");
  settingsToggle.click();
  assert.equal(document.getElementById("settings-panel").hidden, false);
  const nodePath = document.getElementById("node-path");
  nodePath.value = "/opt/homebrew/bin/node";
  document.getElementById("settings-save").click();
  assert.equal(posted.at(-1).name, "save-settings");
  assert.equal(posted.at(-1).data.nodePath, "/opt/homebrew/bin/node");
});

test("manual server IP has a persistent plugin preference default", () => {
  const info = JSON.parse(fs.readFileSync("Info.json", "utf8"));
  assert.equal(info.preferenceDefaults.serverIP, "");
});
