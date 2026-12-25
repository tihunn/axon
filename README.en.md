# Axon

[Русский](README.md)

A task map for people who work alone. Each block is one short phrase: what to do and how you will know it is done.
When you finish, you mark how it went. A bubble pops out of the block for your notes, and the next task grows from it.

The interface and the documents are in Russian only.

![The whole map: three branches, blocks and braided threads between them](docs/img/map.png)

## Run

You need Windows, [Node.js](https://nodejs.org) 22 or newer (tested on 26) and Chrome or Edge. There is nothing else to install.

Double-click `Axon.bat`. Your maps are saved in `Documents\Axon`.

## Use

1. Type your first task and press Enter.
2. After working on it, press one of four buttons: «Готово» (done), «Криво» (came out wrong), «Застрял» (stuck) or «Не туда» (wrong way). Write a few words in the bubble.
3. Type the next task yourself, or click the dice to get three suggestions.

![A bubble has popped out of the "came out wrong" button, with three suggested tasks below it](docs/img/bubble.png)

Progress earns achievements. Easy ones appear in the corner, hard ones in the middle of the screen.

![A big achievement: a gold coin and sparks](docs/img/award.png)

## Assistant

Suggestions come from an AI agent: Claude or Codex with your subscription, any service with an API key, or your own command. Without an agent, they come from a built-in set.

The agent receives the open block with its pictures, the chain leading to it, its neighbours, and short names of other blocks. If you choose a project folder, it also receives the last twelve git commits. Everything else stays on your computer.
Suggestions are prepared as soon as you open a block. To stop that, turn off «Готовить варианты заранее» in the settings.

## License

[MIT](LICENSE). The sounds were made with Stable Audio.
