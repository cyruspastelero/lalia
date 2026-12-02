"use strict";
// The one place that decides which AI endpoints Lalia may talk to.
// HTTPS anywhere; plain HTTP only on this Mac (loopback). Nothing else.

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

class EndpointError extends Error {}

function isLoopback(url) {
  return LOOPBACK_HOSTS.has(url.hostname);
}

/** Parses and checks a base URL typed by the user. Returns a URL without a trailing slash. */
function validateEndpoint(input) {
  let url;
  try {
    url = new URL(String(input || "").trim());
  } catch {
    throw new EndpointError("Enter a valid endpoint URL, like http://localhost:4000.");
  }
  if (!url.hostname || (url.protocol !== "https:" && url.protocol !== "http:")) {
    throw new EndpointError("Enter a valid endpoint URL, like http://localhost:4000.");
  }
  if (url.username || url.password) {
    throw new EndpointError("Put the API key in the key field, not in the URL.");
  }
  if (url.protocol === "http:" && !isLoopback(url)) {
    throw new EndpointError("Remote endpoints need HTTPS. Plain HTTP works only for localhost.");
  }
  url.search = "";
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "");
  return url;
}

/** scheme://host:port, with the default port filled in, so keys bind to exactly one server. */
function originOf(input) {
  const url = validateEndpoint(input);
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  return `${url.protocol}//${url.hostname}:${port}`;
}

/** Joins an endpoint path onto the base, keeping any prefix such as /v1. */
function endpointUrl(base, path) {
  const url = validateEndpoint(base);
  const prefix = url.pathname.replace(/\/+$/, ""); // a URL's path is never empty: "/" at least
  return `${url.origin}${prefix}/${path.replace(/^\/+/, "")}`;
}

module.exports = { EndpointError, validateEndpoint, originOf, endpointUrl, isLoopback };
