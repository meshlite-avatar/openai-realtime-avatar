// Runs the server with fake settings. It never calls MeshLite: the network call is replaced.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp, readConfig, configProblems } from "../server.js";

async function withServer(env, fetchImpl, run) {
  const config = readConfig({ PORT: "0", MESHLITE_ORIGIN: "http://localhost:3000", ...env });
  const server = createApp(config, { fetchImpl });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await run(base); } finally { server.close(); }
}

const noNetwork = () => { throw new Error("MeshLite must not be called in this test"); };
const keys = { MESHLITE_SECRET_KEY: "ml_sk_test_fake", MESHLITE_PUBLISHABLE_KEY: "ml_pk_test_fake" };

test("without keys, the session route says which setting to add", async () => {
  await withServer({}, noNetwork, async (base) => {
    const response = await fetch(`${base}/api/meshlite-session`, { method: "POST" });
    const body = await response.json();
    assert.equal(response.status, 500);
    assert.equal(body.error.code, "CONFIG_MISSING");
    assert.match(body.error.message, /Set MESHLITE_SECRET_KEY/);
    assert.equal(body.error.retryable, false);
  });
});

test("health and page work without keys", async () => {
  await withServer({}, noNetwork, async (base) => {
    const health = await (await fetch(`${base}/api/health`)).json();
    assert.equal(health.configured, false);
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /console\.meshlite\.io\/sdk\/\d+\.\d+\.\d+\/meshlite\.js/);
  });
});

test("a page on another origin is refused before MeshLite is called", async () => {
  await withServer(keys, noNetwork, async (base) => {
    const response = await fetch(`${base}/api/meshlite-session`, { method: "POST", headers: { Origin: "http://localhost:5173" } });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, "ORIGIN_MISMATCH");
  });
});

test("the session route sends the documented request and returns only the token", async () => {
  let sent;
  const fakeFetch = async (url, init) => {
    sent = { url, init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ object: "client_session", sessionToken: "tok_fake", expiresIn: 120 }), { status: 201 });
  };
  await withServer({ ...keys, MESHLITE_AVATAR: "av_fake" }, fakeFetch, async (base) => {
    const response = await fetch(`${base}/api/meshlite-session`, { method: "POST", headers: { Origin: "http://localhost:3000" } });
    assert.deepEqual(await response.json(), { sessionToken: "tok_fake" });
  });
  assert.equal(sent.url, "https://console.meshlite.io/api/v1/client-sessions");
  assert.equal(sent.init.headers.Authorization, "Bearer ml_sk_test_fake");
  assert.equal(sent.body.publishableKey, "ml_pk_test_fake");
  assert.equal(sent.body.origin, "http://localhost:3000");
  assert.equal(sent.body.avatar, "av_fake");
});

test("a MeshLite refusal is passed to the page with its code", async () => {
  const fakeFetch = async () => new Response(JSON.stringify({ error: { code: "ORIGIN_NOT_ALLOWED", message: "The origin is not authorized.", retryable: false } }), { status: 403 });
  await withServer(keys, fakeFetch, async (base) => {
    const response = await fetch(`${base}/api/meshlite-session`, { method: "POST" });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, "ORIGIN_NOT_ALLOWED");
  });
});

test("placeholders copied from .env.example count as missing", () => {
  const problems = configProblems(readConfig({ MESHLITE_SECRET_KEY: "ml_sk_test_...", MESHLITE_PUBLISHABLE_KEY: "ml_pk_test_..." }));
  assert.equal(problems.length, 2);
  assert.match(problems[0], /Set MESHLITE_SECRET_KEY/);
});

test("test and live keys cannot be mixed", () => {
  const problems = configProblems(readConfig({ MESHLITE_SECRET_KEY: "ml_sk_live_x", MESHLITE_PUBLISHABLE_KEY: "ml_pk_test_x" }));
  assert.equal(problems.length, 1);
});
