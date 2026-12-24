function findNodeBinary(utils, preferences) {
  const configuredPath = preferences.get("nodePath");
  if (typeof configuredPath === "string" && configuredPath.trim()) {
    const nodePath = configuredPath.trim();
    return utils.fileInPath(nodePath)
      ? { path: nodePath, error: "" }
      : { path: null, error: `Node.js was not found at the configured path: ${nodePath}` };
  }

  if (utils.fileInPath("node")) return { path: "node", error: "" };
  return {
    path: null,
    error: "Node.js was not found on IINA's PATH. Set its executable path in plugin Preferences.",
  };
}

module.exports = { findNodeBinary };
