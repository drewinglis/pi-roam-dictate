// The route on a real Pi Roam server, in front of a stand-in speech-to-text server.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { owner as machineOwner, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { TRANSCRIBE_PATH } from "../own.ts";
import { pluginCopy, sttServer } from "./stt.ts";

let t: TestServer;
let stt: Awaited<ReturnType<typeof sttServer>>;
let copy: Awaited<ReturnType<typeof pluginCopy>>;
let token: string;

beforeEach(async () => {
	stt = await sttServer();
	copy = await pluginCopy();
	t = await testServer({ plugins: [copy.plugin] }, context);
	token = t.token(await machineOwner(t, context));
});
afterEach(async () => {
	await t?.close(context);
	stt.close();
	await copy.remove();
});

async function send(body: Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) {
	const response = await fetch(`http://127.0.0.1:${t.port}${TRANSCRIBE_PATH}`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}`, "content-type": "audio/webm;codecs=opus", ...headers },
		body,
	});
	const json = response.headers.get("content-type")?.startsWith("application/json") === true;
	return { status: response.status, answer: json ? await response.json() : undefined };
}

const AUDIO = Uint8Array.of(1, 2, 3, 255);

/** Names the stand-in server, and waits until the plugin uses it. */
async function set() {
	await stt.setIn(t.dataDir);
	const end = Date.now() + 10_000;
	while ((await send(AUDIO)).status === 503) {
		assert.ok(Date.now() < end, "the config file was never read");
		await sleep(50);
	}
	stt.heard.length = 0;
}

it("passes a recording on as a file, and answers its words", async () => {
	await set();
	assert.deepEqual(await send(AUDIO), { status: 200, answer: { kind: "text", text: "Hello there." } });
	const file = { path: "/v1/audio/transcriptions", name: "speech.webm", type: "audio/webm", model: "whisper-1" };
	assert.deepEqual(stt.heard, [{ ...file, bytes: AUDIO }]);
	await send(AUDIO, { "content-type": "audio/mp4" });
	assert.equal(stt.heard[1]?.name, "speech.m4a");
	assert.deepEqual(t.errors, []);
});

it("says when no server is set", async () => {
	assert.deepEqual(await send(AUDIO), { status: 503, answer: { kind: "failed", why: "not-set" } });
});

it("takes recordings from signed-in people only", async () => {
	await set();
	assert.equal((await send(AUDIO, { authorization: "" })).status, 401);
	assert.equal((await send(AUDIO, { "content-type": "text/html" })).status, 415);
	assert.deepEqual(stt.heard, []);
});

it("takes more than Pi Roam's default megabyte, up to a limit", async () => {
	await set();
	assert.equal((await send(new Uint8Array(2 * 1024 * 1024))).status, 200);
	assert.equal(stt.heard[0]?.bytes.length, 2 * 1024 * 1024);
	assert.deepEqual(await send(new Uint8Array(9 * 1024 * 1024)), {
		status: 413,
		answer: { kind: "failed", why: "too-large" },
	});
	assert.equal(stt.heard.length, 1);
});

it("says that it failed when the server gives no words", async () => {
	await set();
	for (const [status, body] of [
		[401, "Invalid API key"],
		[302, ""],
		[200, "{}"],
	] as const) {
		Object.assign(stt.answer, { status, body });
		assert.deepEqual(await send(AUDIO), { status: 502, answer: { kind: "failed", why: "failed" } });
	}
});
