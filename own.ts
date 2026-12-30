// What the page and the server share: the route a recording goes to, and what it answers.

import { method, obj, Server, str } from "@earendil-works/pi-roam/v1";
import { dictatePlugin } from "./plugin.ts";

/** Takes a recording as its body, its type as `content-type`. */
export const TRANSCRIBE_PATH = dictatePlugin.route("transcribe");

/**
 * Where the calling person's page sends its next recording. A page signs in with a token it keeps, not a cookie, so an
 * ordinary request is nobody's: `address` answers the route's address signed in as them, for one request.
 */
export const Dictation = dictatePlugin.remote("dictation", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	state: {},
	methods: { address: method(obj({}), obj({ url: str() })) },
});

/** Why the server has no text for a recording. */
export type Failure = "not-set" | "too-large" | "timeout" | "failed";

export type Answer =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "failed"; readonly why: Failure };
