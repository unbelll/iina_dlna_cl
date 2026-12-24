const dgram = require("node:dgram");

const SSDP_ADDRESS = "239.255.255.250";
const SSDP_PORT = 1900;
const SEARCH_REQUEST = [
  "M-SEARCH * HTTP/1.1",
  `HOST: ${SSDP_ADDRESS}:${SSDP_PORT}`,
  'MAN: "ssdp:discover"',
  "MX: 2",
  "ST: ssdp:all",
  "",
  "",
].join("\r\n");

function locationsFromMessage(message) {
  const locations = [];
  for (const header of message.toString().split(/\r?\n/)) {
    const match = header.match(/^LOCATION:\s*(\S+)/i);
    if (match) locations.push(match[1]);
  }
  return locations;
}

function discoverLocations(timeoutMs) {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
    const locations = new Set();
    let finished = false;
    let bound = false;

    const finish = (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (bound) {
        socket.close();
        bound = false;
      }
      if (error) reject(error);
      else resolve([...locations]);
    };

    const timer = setTimeout(() => finish(), timeoutMs);
    socket.on("error", finish);
    socket.on("message", (message) => {
      for (const location of locationsFromMessage(message)) locations.add(location);
    });
    socket.bind(0, "0.0.0.0", () => {
      bound = true;
      if (finished) {
        socket.close();
        bound = false;
        return;
      }
      socket.send(SEARCH_REQUEST, SSDP_PORT, SSDP_ADDRESS, (error) => {
        if (error) finish(error);
      });
    });
  });
}

async function main() {
  const [command] = process.argv.slice(2);
  let result;

  if (command === "discover") {
    result = await discoverLocations(3500);
  } else if (command === "self-test") {
    const assert = require("node:assert/strict");
    const locations = locationsFromMessage(
      "HTTP/1.1 200 OK\r\nLOCATION: http://192.168.1.10:8200/rootDesc.xml\r\nST: upnp:rootdevice\r\n",
    );
    assert.deepEqual(locations, ["http://192.168.1.10:8200/rootDesc.xml"]);
    result = { ok: true };
  } else {
    throw new Error(`Unknown helper command: ${command}`);
  }

  process.stdout.write(`${JSON.stringify(result)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.message || String(error)}\n`);
  process.exitCode = 1;
});
