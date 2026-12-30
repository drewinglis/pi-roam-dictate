# Dictate

A Pi Roam plugin (`drewinglis.dictate`) that adds a microphone button to the message box. Press it, talk, and press it
again: what you said is transcribed by a speech-to-text server you choose, and put at the caret. Nothing is sent until
you send it.

The recording goes from the browser to Pi Roam's server, which passes it on and keeps no copy.

## Install

```sh
pi-roam plugin install git:github.com/drewinglis/pi-roam-dictate
```

Then name the server in `drewinglis.dictate.json`, in Pi's config folder (`~/.config/pi/server/default/`):

```json
{ "url": "https://stt.example.com/v1" }
```

The server needs OpenAI's `POST /audio/transcriptions` below that address, and has to take the formats browsers record:
WebM, MP4 and Ogg. It is made for [Parakeet](https://github.com/achetronic/parakeet).

## Limits

- **No key of its own.** The plugin sends no `Authorization` header. A server that needs one has to be behind a proxy that
  adds it.
- **The words come all at once**, after you stop.
- **Five minutes at most.** The recording then stops by itself and is transcribed. A server that takes over 55 seconds
  loses it, as does any other failure: record it again.
- **Leaving the conversation drops the recording**, also while it is being transcribed.
- **HTTPS only**, or localhost: browsers give no other page the microphone.
- **On a phone**, the message box shows two plugins' buttons and puts the rest under More, where this one doesn't work:
  picking it closes the menu, which ends the recording.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:browser
```

`npm test` runs the route on a real Pi Roam server, in front of a stand-in speech-to-text server. `npm run test:browser`
records a tone in Chrome or Chromium, named by `CHROMIUM_BIN` if it isn't on the `PATH`. Set `PI_ROAM_SHOTS` to a folder to get screenshots.

On NixOS, npm's Biome binary doesn't run: set `BIOME_BINARY` to one from nixpkgs or Biome's static `musl` build.

## License

[MIT](LICENSE)
