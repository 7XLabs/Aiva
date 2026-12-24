import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";
import { isSigned, SESSION_COOKIE, sessionValue, sign } from "../lib/auth";

const KEYS = ["DASHBOARD_TOKEN", "AIVA_OPEN_DASHBOARD", "NODE_ENV", "EMBED_ALLOWED_ORIGINS"];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, Object.fromEntries(Object.entries(saved).filter(([, v]) => v)));
});
const setEnv = (env: Record<string, string>) => Object.assign(process.env, env);

const visit = (path: string, init: { method?: string; headers?: Record<string, string> } = {}) =>
  proxy(new NextRequest(`https://aiva.test${path}`, init));
const passes = (res: Response) => res.headers.get("x-middleware-next") === "1";

test("production without a token keeps customer data closed", () => {
  setEnv({ NODE_ENV: "production" });
  for (const path of ["/api/dashboard", "/api/metrics", "/api/broadcast", "/api/businesses", "/api/onboard"]) {
    assert.equal(visit(path).status, 401, path);
  }
  assert.match(visit("/dashboard").headers.get("location")!, /\/login\?next=%2Fdashboard/);
  setEnv({ AIVA_OPEN_DASHBOARD: "true" });
  assert.ok(passes(visit("/dashboard")));
});

test("an API route nobody thought about is private by default", () => {
  setEnv({ DASHBOARD_TOKEN: "s3cret" });
  assert.equal(visit("/api/something-new").status, 401);
  assert.equal(visit("/api/publicity").status, 401); // not /api/public
});

test("what callers and visitors need stays public", () => {
  setEnv({ DASHBOARD_TOKEN: "s3cret" });
  for (const path of ["/api/chat", "/api/public/businesses", "/api/voice/incoming", "/api/sms/incoming", "/api/health"]) {
    assert.ok(passes(visit(path)), path);
  }
});

test("header, bearer and session cookie all sign in; wrong ones don't", () => {
  setEnv({ DASHBOARD_TOKEN: "s3cret" });
  const get = (headers: Record<string, string>) => visit("/api/dashboard", { headers });
  assert.ok(passes(get({ "x-aiva-token": "s3cret" })));
  assert.ok(passes(get({ authorization: "Bearer s3cret" })));
  assert.ok(passes(get({ cookie: `${SESSION_COOKIE}=${sessionValue("s3cret")}` })));
  assert.equal(get({ "x-aiva-token": "nope" }).status, 401);
  assert.equal(get({ cookie: `${SESSION_COOKIE}=s3cret` }).status, 401);
});

test("the sign-in link sets a cookie and drops the token from the URL", () => {
  setEnv({ DASHBOARD_TOKEN: "s3cret" });
  const res = visit("/dashboard/calls?token=s3cret");
  assert.equal(res.headers.get("location"), "https://aiva.test/dashboard/calls");
  const cookie = res.headers.get("set-cookie")!;
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /Secure/i);
  assert.doesNotMatch(cookie, /s3cret/);
});

test("other websites can't change anything", () => {
  const res = visit("/api/broadcast", { method: "POST", headers: { "sec-fetch-site": "cross-site" } });
  assert.equal(res.status, 403);
});

test("only listed websites may frame the widget", () => {
  assert.match(visit("/embed/biz_1").headers.get("content-security-policy")!, /frame-ancestors \*/);
  setEnv({ EMBED_ALLOWED_ORIGINS: "https://a.com, https://b.com" });
  assert.equal(
    visit("/embed/biz_1").headers.get("content-security-policy"),
    "frame-ancestors 'self' https://a.com https://b.com"
  );
});

test("signatures are tied to their purpose and value", () => {
  setEnv({ DASHBOARD_TOKEN: "s3cret" });
  const key = sign("calendar", "biz_1");
  assert.ok(isSigned("calendar", "biz_1", key));
  assert.ok(!isSigned("calendar", "biz_2", key));
  assert.ok(!isSigned("voice", "biz_1", key));
  delete process.env.DASHBOARD_TOKEN;
  assert.ok(!isSigned("calendar", "biz_1", undefined));
});
