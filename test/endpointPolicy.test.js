"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { validateEndpoint, originOf, endpointUrl } = require("../electron/lib/endpointPolicy");

test("https endpoints anywhere are allowed", () => {
  assert.equal(validateEndpoint("https://llm.example.com/v1/").toString(), "https://llm.example.com/v1");
});

test("plain http is allowed only on this Mac", () => {
  for (const url of ["http://localhost:4000", "http://127.0.0.1:4000", "http://[::1]:4000"]) {
    assert.doesNotThrow(() => validateEndpoint(url), url);
  }
  for (const url of ["http://llm.example.com", "http://192.168.1.10:4000", "http://localhost.example.com"]) {
    assert.throws(() => validateEndpoint(url), /HTTPS/, url);
  }
});

test("other schemes and credentials in the url are refused", () => {
  assert.throws(() => validateEndpoint("ftp://localhost/"), /valid endpoint/);
  assert.throws(() => validateEndpoint("file:///etc/passwd"), /valid endpoint/);
  assert.throws(() => validateEndpoint("not a url"), /valid endpoint/);
  assert.throws(() => validateEndpoint("https://user:secret@llm.example.com"), /key field/);
});

test("a key's origin includes the default port, so it binds to exactly one server", () => {
  assert.equal(originOf("https://llm.example.com/v1"), "https://llm.example.com:443");
  assert.equal(originOf("http://localhost:4000"), "http://localhost:4000");
  assert.notEqual(originOf("https://llm.example.com"), originOf("https://llm.example.com:8443"));
});

test("endpoint paths keep a /v1 prefix and drop query strings", () => {
  assert.equal(endpointUrl("http://localhost:4000", "chat/completions"), "http://localhost:4000/chat/completions");
  assert.equal(endpointUrl("https://x.dev/v1/?a=1", "/models"), "https://x.dev/v1/models");
});
