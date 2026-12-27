# skript-action

A GitHub Action that checks [Skript](https://github.com/SkriptLang/Skript) scripts by loading them on a real Minecraft server.

Skript is a plugin that lets server owners write game logic in a language close to English. Its scripts are only parsed when a server loads them, so mistakes are usually found in game. This action finds them on every push instead.

## Usage

```yaml
name: Check scripts

on: [push, pull_request]

jobs:
  skript:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7

      - uses: actions/setup-java@v6
        with:
          distribution: temurin
          java-version: 25 # Required by recent Paper versions

      - uses: Romitou/skript-action@main
        with:
          scripts: scripts/**/*.sk
```

The step fails if a script contains an error. Skript's messages, with the line and the file, are in the logs.

### Inputs

| Name      | Description                                 | Default   |
|-----------|---------------------------------------------|-----------|
| `scripts` | Glob pattern of the scripts to load         | `**/*.sk` |
| `addons`  | Names of the addons to install, one per line | none      |

Running this action starts a Minecraft server, and therefore accepts the [Minecraft EULA](https://aka.ms/MinecraftEULA) on your behalf.

## How it works

1. Find the scripts that match the pattern.
2. Download the latest [Skript](https://github.com/SkriptLang/Skript/releases) release, the latest stable [Paper](https://papermc.io) build, and the requested addons from [SkriptTools](https://skripttools.net).
3. Start the server with the scripts, and read its output to find out whether Skript loaded them without errors.
4. Stop the server and report the result.

## Limitations

- Scripts are loaded, but commands and most events are never triggered: this checks syntax, not behaviour.
- Versions cannot be pinned: the latest ones are always used.
- SkriptTools may only have old versions of an addon. If one does not support the current Skript version, the step fails and names it. At the time of writing, this is the case for SkBee and MongoSK.

## Development

Requires Node.js 24, Yarn 1 and, to run the action, Java 25.

```sh
yarn install
yarn lint
yarn build # Bundles the action into dist/, which must be committed
INPUT_SCRIPTS='scripts/**/*.sk' node dist/index.js
```

## History

I wrote the first version in early 2021. I revisited it in December 2026 to support the current Paper API and to make script errors fail the workflow.

## License

[GPL-3.0](LICENSE)
