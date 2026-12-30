// The plugin's config file, `drewinglis.dictate.json`, checked by hand so each problem names its field.

export type Settings = {
	/** The base address of an OpenAI-compatible API (`https://stt.example.com/v1`), without a slash at its end. */
	readonly url: string;
};

/** A field that keeps the file from applying. */
export type Problem = { readonly at: string; readonly text: string };

const FIELDS: ReadonlySet<string> = new Set(["$schema", "url"]);

/** The settings `value` (the file's raw object) makes, or every problem it has. */
export function settingsOf(value: Readonly<Record<string, unknown>>): Settings | readonly Problem[] {
	const problems: Problem[] = Object.keys(value)
		.filter((key) => !FIELDS.has(key))
		.map((key) => ({ at: `/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`, text: "unknown field" }));
	const { url } = value;
	if (typeof url !== "string" || !isAddress(url))
		problems.push({ at: "/url", text: "must be an http or https URL without a user, password, query or hash" });
	return problems.length > 0 ? problems : { url: (url as string).replace(/\/+$/, "") };
}

function isAddress(text: string): boolean {
	const url = URL.parse(text);
	return (
		url !== null &&
		/^https?:$/.test(url.protocol) &&
		url.username === "" &&
		url.password === "" &&
		url.search === "" &&
		url.hash === ""
	);
}
