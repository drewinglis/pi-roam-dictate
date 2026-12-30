// The server's side: the config file naming the speech-to-text server, and the route that passes recordings to it. The
// page can't ask that server itself: Pi Roam's content security policy allows only its own origin.

import { type Ctx, contribute, defineFacet, forbidden, map, reportError, unknown } from "@earendil-works/pi-roam/v1";
import {
	type ConfigEntryReport,
	ConfigFiles,
	configFile,
	defineConfigFile,
	Http,
	HttpFailure,
	type HttpRequest,
	type HttpResponse,
	type LayerRead,
} from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { Dictation, type Failure, TRANSCRIBE_PATH } from "./own.ts";
import { dictatePlugin } from "./plugin.ts";
import { type Settings, settingsOf } from "./settings.ts";
import { isRecording, transcribe } from "./transcribe.ts";

/** Far more than the page's longest recording takes, and less than the 10 MB a proxy in front commonly allows. */
const MAX_BYTES = 8 * 1024 * 1024;

/** Less than the 60 s a proxy in front commonly waits, so the page gets this route's answer and not the proxy's. */
const TIMEOUT_MS = 55_000;

const ROUTE = dictatePlugin.id("transcribe");

const SettingsFile = defineConfigFile({
	name: "drewinglis.dictate.json",
	format: "jsonc",
	schema: map(unknown()),
	display: { "/*": "present" },
	reporters: [ROUTE],
});

/** A layer's value: the one read, the last good one while it can't be read, none when the file is absent. */
function valueIn(layer: LayerRead<Record<string, unknown>>): Record<string, unknown> | undefined {
	if (layer.kind === "read") return layer.value;
	return layer.kind === "unreadable" ? layer.held?.value : undefined;
}

export default defineFacet((host, self) => {
	host.serve(Dictation, (_params, principal, own) => {
		if (principal.kind !== "person") throw forbidden("dictate: a person's page only");
		const signIns = own.get(SignIns, {});
		return {
			address: async (_args, ctx) => {
				const caller = ctx.principal;
				if (caller?.kind !== "person" || caller.signIn === undefined)
					throw forbidden("dictate: sending a recording needs a sign-in");
				return signIns.urlToken({ signIn: caller.signIn, path: TRANSCRIBE_PATH }, ctx);
			},
		};
	});
	self.contribute(ConfigFiles, [SettingsFile]);
	contribute(host, ROUTE, (own) => {
		let settings: Settings | undefined;
		const file = configFile(own, SettingsFile);
		own.on(own.follow(file.attach), ({ value: state }) => {
			// The Pi's own file, else the device's.
			const layer = valueIn(state.layers.pi) === undefined ? "admin" : "pi";
			const value = valueIn(state.layers[layer]);
			const read = value === undefined ? undefined : settingsOf(value);
			const entries: ConfigEntryReport[] = [];
			settings = undefined;
			if (read !== undefined && "url" in read) {
				settings = read;
				entries.push({ at: "/", layer, status: "applied", text: "transcribing" });
			} else {
				for (const { at, text } of read ?? []) entries.push({ at, layer, status: "not-applied", text });
			}
			file.report({ generation: state.generation, reporter: ROUTE, entries });
		});
		own.contribute(Http, {
			routes: { [`POST ${TRANSCRIBE_PATH}`]: { handler: (request, ctx) => answer(request, settings, ctx) } },
		});
	});
});

async function answer(request: HttpRequest, settings: Settings | undefined, ctx: Ctx): Promise<HttpResponse> {
	if ((ctx.principal as { readonly kind?: string } | undefined)?.kind !== "person")
		return { kind: "error", status: 403 };
	const type = request.headers.get("content-type") ?? "";
	if (!isRecording(type)) return { kind: "error", status: 415 };
	if (settings === undefined) return failed("not-set", 503);
	let audio: Uint8Array<ArrayBuffer>;
	try {
		const chunks: Uint8Array[] = [];
		for await (const chunk of request.body(MAX_BYTES)) chunks.push(chunk);
		audio = Buffer.concat(chunks);
	} catch (error) {
		if (error instanceof HttpFailure && error.status === 413) return failed("too-large", 413);
		throw error;
	}
	const timeout = AbortSignal.timeout(TIMEOUT_MS);
	const signal = ctx.abortSignal === undefined ? timeout : AbortSignal.any([ctx.abortSignal, timeout]);
	try {
		return { kind: "json", value: { kind: "text", text: await transcribe(settings, audio, type, signal) } };
	} catch (error) {
		if (ctx.abortSignal?.aborted === true) throw error;
		reportError("dictate: a recording was not transcribed", error, ctx);
		return timeout.aborted ? failed("timeout", 504) : failed("failed", 502);
	}
}

function failed(why: Failure, status: number): HttpResponse {
	return { kind: "json", value: { kind: "failed", why }, status };
}
