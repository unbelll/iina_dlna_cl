function decodeXml(value) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;",
  })[character]);
}

function formatError(error) {
  if (typeof error === "string") return error;
  if (error == null) return "Unknown error.";
  if (error instanceof Error && error.message) return error.message;
  if (typeof error !== "object") return String(error);

  const details = [];
  for (const key of [
    "localizedDescription",
    "localizedFailureReason",
    "localizedRecoverySuggestion",
    "message",
    "reason",
    "description",
    "domain",
    "code",
    "statusCode",
  ]) {
    const value = error[key];
    if (value !== undefined && value !== null && String(value)) {
      details.push(`${key}: ${String(value)}`);
    }
  }
  if (details.length) return details.join("; ");

  try {
    const serialized = JSON.stringify(error);
    if (serialized && serialized !== "{}") return serialized;
  } catch (serializationError) {
    return `Error object could not be serialized: ${serializationError.message || String(serializationError)}`;
  }
  return `Unrecognized error object (${Object.keys(error).join(", ") || "no enumerable properties"}).`;
}

function tagValue(xml, tag) {
  const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = xml.match(
    new RegExp(`<(?:(?:[\\w.-]+):)?${escapedTag}\\b[^>]*>([\\s\\S]*?)<\\/(?:(?:[\\w.-]+):)?${escapedTag}\\s*>`, "i"),
  );
  return match ? decodeXml(match[1].trim()) : "";
}

function resolveUrl(base, target) {
  if (/^https?:\/\//i.test(target)) return target;
  const originMatch = base.match(/^(https?:\/\/[^/]+)/i);
  if (!originMatch) throw new Error(`Invalid base URL: ${base}`);
  const origin = originMatch[1];
  if (target.startsWith("/")) return `${origin}${target}`;

  const basePath = base.slice(origin.length);
  const directory = basePath.slice(0, basePath.lastIndexOf("/") + 1);
  return `${origin}${directory}${target}`;
}

function parseDidl(didl) {
  const items = [];
  const entries = didl.match(/<(?:[\w.-]+:)?(?:item|container)\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?(?:item|container)\s*>/gi) || [];

  for (const entry of entries) {
    const isContainer = /^<(?:[\w.-]+:)?container\b/i.test(entry);
    const idMatch = entry.match(/\bid=["']([^"']*)["']/i);
    const parentMatch = entry.match(/\bparentID=["']([^"']*)["']/i);
    const resourceMatch = entry.match(
      /<(?:[\w.-]+:)?res\b([^>]*)>([\s\S]*?)<\/(?:[\w.-]+:)?res\s*>/i,
    );
    const resource = resourceMatch ? decodeXml(resourceMatch[2].trim()) : "";
    const protocolMatch = resourceMatch && resourceMatch[1].match(/\bprotocolInfo=["']([^"']*)["']/i);
    const protocolInfo = protocolMatch ? decodeXml(protocolMatch[1]).toLowerCase() : "";
    const className = tagValue(entry, "class").toLowerCase();
    const isNonVideo = /audio|image/.test(className) || /:(?:audio|image)\//.test(protocolInfo);
    const looksLikeVideo =
      className.includes("video") ||
      protocolInfo.includes(":video/") ||
      /\.(mkv|mp4|m4v|mov|avi|wmv|webm|mpeg|mpg|ts)(?:$|[?#])/i.test(resource);
    items.push({
      id: idMatch ? decodeXml(idMatch[1]) : "",
      parentId: parentMatch ? decodeXml(parentMatch[1]) : "",
      title: tagValue(entry, "title") || "Untitled",
      isContainer,
      isVideo: isContainer || (!isNonVideo && (looksLikeVideo || (!className && !protocolInfo))),
      url: isContainer ? "" : resource,
    });
  }

  return items;
}

async function getText(http, url) {
  const response = await http.get(url, {
    headers: { "User-Agent": "IINA DLNA Browser" },
  });
  if (response.statusCode < 200 || response.statusCode >= 300) {
    const body = response.text ? `: ${response.text.slice(0, 400)}` : "";
    throw new Error(`HTTP ${response.statusCode} ${response.reason || ""}${body}`.trim());
  }
  return response.text;
}

async function loadDevice(http, descriptionUrl) {
  const description = await getText(http, descriptionUrl);
  const baseUrl = tagValue(description, "URLBase") || descriptionUrl;
  const serviceBlocks = description.match(/<(?:[\w.-]+:)?service\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?service\s*>/gi) || [];

  for (const block of serviceBlocks) {
    const serviceType = tagValue(block, "serviceType");
    const controlPath = tagValue(block, "controlURL");
    if (serviceType.includes(":ContentDirectory:") && controlPath) {
      return {
        id: descriptionUrl,
        name: tagValue(description, "friendlyName") || descriptionUrl,
        controlURL: resolveUrl(baseUrl, controlPath),
        serviceType,
        manual: true,
      };
    }
  }
  throw new Error("No UPnP ContentDirectory service was found in the device description.");
}

function isIPv4Address(value) {
  const parts = value.split(".");
  return parts.length === 4 && parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const number = Number(part);
    return number >= 0 && number <= 255;
  });
}

function descriptionCandidates(ip) {
  return [
    `http://${ip}:8200/rootDesc.xml`,
    `http://${ip}:32469/DeviceDescription.xml`,
    `http://${ip}:9001/description/fetch`,
    `http://${ip}:5001/description/fetch`,
    `http://${ip}:8895/description.xml`,
  ];
}

async function connectManual(http, ip) {
  if (typeof ip !== "string" || !isIPv4Address(ip.trim())) {
    throw new Error("Enter a valid IPv4 address, such as 192.168.1.20.");
  }

  const errors = [];
  for (const candidate of descriptionCandidates(ip.trim())) {
    try {
      return await loadDevice(http, candidate);
    } catch (error) {
      errors.push(`${candidate}: ${formatError(error)}`);
    }
  }
  throw new Error(`Could not find a DLNA ContentDirectory at common endpoints. ${errors.join(" ")}`);
}

async function browse(utils, request) {
  const { controlURL, serviceType, objectId = "0" } = request;
  if (!/^https?:\/\//i.test(controlURL || "") || !serviceType || !/^[\w:.-]+$/.test(serviceType)) {
    throw new Error("The selected server has no valid ContentDirectory service.");
  }

  const body = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">',
    "<s:Body>",
    `<u:Browse xmlns:u="${serviceType}">`,
    `<ObjectID>${escapeXml(objectId)}</ObjectID>`,
    "<BrowseFlag>BrowseDirectChildren</BrowseFlag>",
    "<Filter>*</Filter>",
    "<StartingIndex>0</StartingIndex>",
    "<RequestedCount>200</RequestedCount>",
    "<SortCriteria></SortCriteria>",
    "</u:Browse>",
    "</s:Body>",
    "</s:Envelope>",
  ].join("");
  let result;
  try {
    result = await utils.exec("/usr/bin/curl", [
      "--disable",
      "--silent",
      "--show-error",
      "--connect-timeout",
      "5",
      "--max-time",
      "20",
      "--request",
      "POST",
      "--header",
      'Content-Type: text/xml; charset="utf-8"',
      "--header",
      `SOAPAction: "${serviceType}#Browse"`,
      "--header",
      "Expect:",
      "--data-binary",
      body,
      "--write-out",
      "\nIINA_DLNA_HTTP_STATUS:%{http_code}",
      controlURL,
    ]);
  } catch (error) {
    throw new Error(`UPnP Browse request to ${controlURL} failed: ${formatError(error)}`);
  }

  if (result.status !== 0) {
    const details = result.stderr ? `: ${result.stderr.trim()}` : "";
    throw new Error(`UPnP Browse request to ${controlURL} failed (curl exit ${result.status})${details}`);
  }

  const statusMarker = "\nIINA_DLNA_HTTP_STATUS:";
  const statusPosition = result.stdout.lastIndexOf(statusMarker);
  if (statusPosition < 0) {
    throw new Error("The UPnP Browse response did not include an HTTP status.");
  }

  const responseText = result.stdout.slice(0, statusPosition);
  const statusCode = Number(result.stdout.slice(statusPosition + statusMarker.length).trim());
  if (!Number.isInteger(statusCode) || statusCode < 200 || statusCode >= 300) {
    const bodyText = responseText ? `: ${responseText.slice(0, 400)}` : "";
    throw new Error(`HTTP ${statusCode || "unknown"} from ${controlURL}${bodyText}`);
  }

  const didl = tagValue(responseText, "Result");
  if (!didl) throw new Error("The DLNA server returned no media listing.");
  return { objectId, items: parseDidl(didl) };
}

async function discover(http, locations) {
  const servers = [];
  const warnings = [];
  for (const location of locations) {
    try {
      const server = await loadDevice(http, location);
      server.manual = false;
      servers.push(server);
    } catch (error) {
      warnings.push(formatError(error));
    }
  }
  return { servers, warnings };
}

module.exports = { browse, connectManual, discover, formatError, isIPv4Address };
