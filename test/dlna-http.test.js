const assert = require("node:assert/strict");
const test = require("node:test");
const { browse, connectManual, discover, formatError, isIPv4Address } = require("../src/dlna-http.js");

const description = [
  "<root>",
  "<URLBase>http://192.168.1.20:32469/</URLBase>",
  "<device><friendlyName>Living Room</friendlyName>",
  "<serviceList><service>",
  "<serviceType>urn:schemas-upnp-org:service:ContentDirectory:1</serviceType>",
  "<controlURL>/ctl/ContentDir</controlURL>",
  "</service></serviceList></device></root>",
].join("");

test("manual connection tries known endpoints and resolves the ContentDirectory URL", async () => {
  const requested = [];
  const http = {
    async get(url) {
      requested.push(url);
      if (url === "http://192.168.1.20:32469/DeviceDescription.xml") {
        return { statusCode: 200, text: description };
      }
      return { statusCode: 404, reason: "Not Found", text: "" };
    },
  };

  const server = await connectManual(http, " 192.168.1.20 ");

  assert.equal(requested[0], "http://192.168.1.20:8200/rootDesc.xml");
  assert.equal(requested[1], "http://192.168.1.20:32469/DeviceDescription.xml");
  assert.equal(server.name, "Living Room");
  assert.equal(server.controlURL, "http://192.168.1.20:32469/ctl/ContentDir");
  assert.equal(server.manual, true);
});

test("manual connection rejects malformed IPv4 without making a request", async () => {
  let requestCount = 0;
  await assert.rejects(
    connectManual({ get: async () => { requestCount += 1; } }, "192.168.1.999"),
    /valid IPv4 address/,
  );
  assert.equal(requestCount, 0);
  assert.equal(isIPv4Address("192.168.1.20"), true);
  assert.equal(isIPv4Address("not-an-ip"), false);
});

test("SSDP locations are resolved through IINA HTTP and return browseable servers", async () => {
  const result = await discover(
    { get: async () => ({ statusCode: 200, text: description }) },
    ["http://192.168.1.20:32469/DeviceDescription.xml"],
  );
  assert.equal(result.servers.length, 1);
  assert.equal(result.servers[0].name, "Living Room");
  assert.equal(result.servers[0].manual, false);
  assert.deepEqual(result.warnings, []);
});

test("browsing posts raw SOAP with curl and parses video items", async () => {
  const mediaXml = '<DIDL-Lite><item id="movie"><dc:title>Movie &amp; More</dc:title><upnp:class>object.item.videoItem</upnp:class><res protocolInfo="http-get:*:video/mp4:*">http://192.168.1.20/movie.mp4</res></item></DIDL-Lite>';
  const soapResponse = `<Envelope><Result>${mediaXml.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</Result></Envelope>`;
  let command;
  const utils = {
    async exec(path, args) {
      command = { path, args };
      return { status: 0, stdout: `${soapResponse}\nIINA_DLNA_HTTP_STATUS:200`, stderr: "" };
    },
  };

  const result = await browse(utils, {
    controlURL: "http://192.168.1.20:32469/ctl/ContentDir",
    serviceType: "urn:schemas-upnp-org:service:ContentDirectory:1",
    objectId: "folder&one",
  });

  assert.equal(command.path, "/usr/bin/curl");
  assert.equal(command.args.at(-1), "http://192.168.1.20:32469/ctl/ContentDir");
  assert.equal(command.args[command.args.indexOf("--data-binary") + 1].includes("<ObjectID>folder&amp;one</ObjectID>"), true);
  assert.match(command.args.find((argument) => argument.startsWith("SOAPAction:")), /#Browse/);
  assert.equal(result.items[0].title, "Movie & More");
  assert.equal(result.items[0].isVideo, true);
});

test("browsing reports the SOAP fault body from HTTP errors", async () => {
  const utils = {
    async exec() {
      return {
        status: 0,
        stdout: "<s:Fault><errorDescription>Invalid Action</errorDescription></s:Fault>\nIINA_DLNA_HTTP_STATUS:500",
        stderr: "",
      };
    },
  };

  await assert.rejects(
    browse(utils, {
      controlURL: "http://192.168.1.20:8200/ctl/ContentDir",
      serviceType: "urn:schemas-upnp-org:service:ContentDirectory:1",
    }),
    /HTTP 500 .*Invalid Action/,
  );
});

test("native HTTP error details are converted to readable text", () => {
  assert.equal(
    formatError({ localizedDescription: "Connection refused", code: -1004 }),
    "localizedDescription: Connection refused; code: -1004",
  );
  assert.equal(formatError({}), "Unrecognized error object (no enumerable properties).");
});
