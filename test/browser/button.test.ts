// The button in a real browser on a real server. The browser records a tone in place of a microphone: headless Chromium
// has none.
import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { pluginCopy, sttServer } from "../stt.ts";

const skip = BROWSER_SKIP;
const DICTATE = `button[aria-label="Dictate"]`;
const STOP = `button[aria-label="Stop dictating"]`;
const TRANSCRIBING = `button[aria-label="Transcribing…"]`;
const FIELD = "[data-composer-field]";
const TONE = `
	window.tracks = [];
	// As the standard has it and Firefox does: a recorder that has stopped names no type.
	const type = Object.getOwnPropertyDescriptor(MediaRecorder.prototype, "mimeType").get;
	Object.defineProperty(MediaRecorder.prototype, "mimeType", {
		get() { return this.state === "inactive" ? "" : type.call(this); },
	});
	navigator.mediaDevices.getUserMedia = async () => {
		const audio = new AudioContext();
		const tone = audio.createOscillator();
		const out = audio.createMediaStreamDestination();
		tone.connect(out);
		tone.start();
		window.tracks.push(...out.stream.getTracks());
		return out.stream;
	};`;

let page: OpenedPage;
let stt: Awaited<ReturnType<typeof sttServer>>;
let copy: Awaited<ReturnType<typeof pluginCopy>>;

async function open(viewport: typeof DESKTOP | typeof PHONE = DESKTOP) {
	page = await openPage({ plugins: [copy.plugin, TEST_MODEL_PROVIDER], as: owner, viewport }, context);
	await stt.setIn(page.server.dataDir);
	const by = await owner(page.server, context);
	const session = await page.server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const provider = await testModelProvider(page.server, { workspace: pi, by, script: ["Hello."] }, ctx);
		const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } } as const;
		const maker = { kind: "person", person: by.person } as const;
		return sessionOf(
			(await makeWorkspace(things, SessionWorkspace, { workspace: pi, name: "S", input, by: maker }, ctx)).workspace,
		);
	}, context);
	await page.open(`/at/w/${session}`);
	await page.browser.wait(there(DICTATE));
	await page.browser.evaluate(`(() => {${TONE}})()`);
}

beforeEach(async () => {
	if (skip !== false) return;
	stt = await sttServer();
	copy = await pluginCopy();
});
afterEach(async () => {
	if (skip !== false) return;
	await page?.close(context);
	stt.close();
	await copy.remove();
});

const there = (selector: string) => `(document.querySelector('${selector}')?.checkVisibility() ?? false)`;
const text = () => page.browser.evaluate<string>(`document.querySelector("${FIELD}").innerText`);
const released = `window.tracks.length > 0 && window.tracks.every((track) => track.readyState === "ended")`;
const shot = async (name: string) => {
	const { PI_ROAM_SHOTS } = process.env;
	if (PI_ROAM_SHOTS !== undefined) await page.browser.screenshot(join(PI_ROAM_SHOTS, `${name}.png`));
};

for (const [name, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
] as const)
	it(`puts what was said in the message, without sending it: ${name}`, { skip }, async () => {
		await open(viewport);
		let answered = () => {};
		stt.answer.wait = new Promise<void>((resolve) => {
			answered = resolve;
		});
		await shot(`${name}-idle`);
		await page.browser.click(DICTATE);
		await page.browser.wait(`document.querySelector('[role="timer"]')?.innerText === "0:01"`);
		await shot(`${name}-recording`);
		await page.browser.click(STOP);
		await page.browser.wait(there(TRANSCRIBING));
		await page.browser.wait(released);
		await shot(`${name}-transcribing`);
		answered();
		await page.browser.wait(`document.querySelector("${FIELD}").innerText.includes("Hello there.")`);
		await page.browser.wait(there(DICTATE));
		await shot(`${name}-done`);
		assert.equal(stt.heard.length, 1);
		assert.equal(stt.heard[0]?.name, "speech.webm");
		// WebM's first bytes, and more than its headers.
		assert.deepEqual([...stt.heard[0].bytes.slice(0, 4)], [0x1a, 0x45, 0xdf, 0xa3]);
		assert.ok(stt.heard[0].bytes.length > 1_000, `${stt.heard[0].bytes.length} bytes`);
		assert.deepEqual(page.browser.errors, []);
	});

it("says when the microphone is blocked, no words came or transcribing failed", { skip }, async () => {
	await open();
	const says = (words: string) => page.browser.wait(`document.body.innerText.includes("${words}")`);
	const round = async () => {
		await page.browser.click(DICTATE);
		await page.browser.wait(there(STOP));
		await page.browser.click(STOP);
	};
	stt.answer.body = JSON.stringify({ text: "" });
	await round();
	await says("No words heard");
	stt.answer.status = 500;
	await round();
	await says("The recording wasn't transcribed");
	await shot("desktop-failed");
	await page.browser.evaluate(
		`navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("no", "NotAllowedError"); }`,
	);
	await page.browser.click(DICTATE);
	await says("The browser blocked the microphone");
	assert.equal((await text()).includes("Hello"), false);
});

it("lets the microphone go when the person leaves the session", { skip }, async () => {
	await open();
	await page.browser.click(DICTATE);
	await page.browser.wait(there(STOP));
	await page.browser.evaluate(
		`[...document.querySelectorAll("a, button")].find((each) => each.innerText.trim() === "New").click()`,
	);
	await page.browser.wait(`!${there(STOP)}`);
	await page.browser.wait(released);
	assert.deepEqual(stt.heard, []);
});
