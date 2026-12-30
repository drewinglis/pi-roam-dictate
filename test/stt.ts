// A stand-in speech-to-text server, and a copy of the plugin for a test server to load.
import { cp, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

export type Heard = {
	readonly path: string | undefined;
	readonly name: string;
	readonly type: string;
	readonly bytes: Uint8Array;
	readonly model: unknown;
};

/** Answers what `answer` holds, after `answer.wait`, and keeps what it was sent. */
export async function sttServer() {
	const heard: Heard[] = [];
	const answer = { status: 200, body: JSON.stringify({ text: " Hello there. " }), wait: Promise.resolve() };
	const server = createServer(async (request, response) => {
		const chunks: Buffer[] = [];
		for await (const chunk of request) chunks.push(chunk);
		const headers = { "content-type": request.headers["content-type"]! };
		const form = await new Response(Buffer.concat(chunks), { headers }).formData();
		const file = form.get("file") as File;
		heard.push({
			path: request.url,
			name: file.name,
			type: file.type,
			bytes: await file.bytes(),
			model: form.get("model"),
		});
		await answer.wait;
		response.writeHead(answer.status, { location: "/login" }).end(answer.body);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		heard,
		answer,
		/** Names this server in the config file of the Pi whose data folder is `dataDir`. */
		setIn: (dataDir: string) =>
			writeFile(
				join(dataDir, "drewinglis.dictate.json"),
				JSON.stringify({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/` }),
			),
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}

/** The plugin alone: a server takes the Pi Roam in this repository's `node_modules` for plugins inside it. */
export async function pluginCopy() {
	const folder = await mkdtemp(join(tmpdir(), "pi-roam-dictate-"));
	const plugin = join(folder, "plugin");
	for (const file of await readdir(ROOT))
		if (/^(plugin|package)\.json$|\.(tsx?|css)$/.test(file)) await cp(join(ROOT, file), join(plugin, file));
	return { plugin, remove: () => rm(folder, { recursive: true, force: true }) };
}
