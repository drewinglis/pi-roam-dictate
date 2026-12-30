import assert from "node:assert/strict";
import { it } from "node:test";
import { settingsOf } from "../settings.ts";

it("takes the server's address, without a slash at its end", () => {
	assert.deepEqual(settingsOf({ url: "https://stt.test/v1/" }), { url: "https://stt.test/v1" });
});

it("refuses anything else, naming the field", () => {
	const bad = [{ at: "/url", text: "must be an http or https URL without a user, password, query or hash" }];
	for (const url of [undefined, 3, "", "stt.test", "ftp://x", "https://a:b@x", "https://x/?a=1", "https://x/#a"])
		assert.deepEqual(settingsOf({ url }), bad);
	assert.deepEqual(settingsOf({ url: "https://x", key: "k" }), [{ at: "/key", text: "unknown field" }]);
});
