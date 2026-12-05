"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ModelStore } = require("../electron/lib/models");

test("a model file changed on disk is deleted instead of loaded", async () => {
  const models = new ModelStore(fs.mkdtempSync(path.join(os.tmpdir(), "lalia-models-")));
  const file = models.pathFor("tiny.en");
  fs.writeFileSync(file, "not the real model");
  await assert.rejects(models.verifiedPath("tiny.en"), /was changed, so Lalia deleted it/);
  assert.equal(fs.existsSync(file), false);
});

test("the models folder is private to the user", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lalia-models-"));
  new ModelStore(dir);
  assert.equal(fs.statSync(path.join(dir, "models")).mode & 0o777, 0o700);
});

test("a real model passes the check", { skip: !process.env.LALIA_TEST_MODEL && "set LALIA_TEST_MODEL" }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lalia-models-"));
  const models = new ModelStore(dir);
  fs.symlinkSync(process.env.LALIA_TEST_MODEL, models.pathFor("base.en"));
  assert.equal(await models.verifiedPath("base.en"), models.pathFor("base.en"));
});

test("a catalog model downloads outside the locked-down renderer session", { skip: !process.env.LALIA_TEST_DOWNLOAD && "set LALIA_TEST_DOWNLOAD=1 (fetches 78 MB)" }, async () => {
  const models = new ModelStore(fs.mkdtempSync(path.join(os.tmpdir(), "lalia-models-")));
  await models.download("tiny.en");
  assert.equal(await models.verifiedPath("tiny.en"), models.pathFor("tiny.en"));
});
