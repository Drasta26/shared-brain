# Shared Brain

**One AI does your work. Other AIs check it. You just talk.**

> "Write me a budget plan, then have Gemini review it and Mistral check the numbers."

Your main AI (Claude, for example) does the work. Other models review it and send their feedback back. Your main AI can argue with them, then tells you what it accepts and why.

## Pick your way

| | Copy-paste prompt | Installed version |
|---|---|---|
| Setup | None | About 5 minutes, one time |
| Works in | Any AI chat | Claude Desktop, and other apps that run local MCP plug-ins |
| Who carries messages between AIs | You | It does |
| Automatic or scheduled reviews | No | Yes |
| Saves every version and decision | No | Yes |
| Asks you before anything is sent | You do the sending yourself | Yes, in a window with Yes and No |
| Safety limits | Asked for, not enforced | Built into the code |
| API key and cost | No key needed | You pay the AI companies for each review |

**Not sure? Start with the [copy-paste prompt](PROMPT.md).**

## Install in Claude Desktop

**Status: early test version, for Mac and Linux.** One person has tried it on a Mac: the Yes/No window worked, and Gemini, Mistral and DeepSeek all sent reviews, through OpenRouter. ChatGPT, Kimi, Claude and Ollama as reviewers are untried, and so are separate keys for each company. Windows is not supported.

1. [Download the installer](https://github.com/Drasta26/shared-brain/raw/main/download/shared-brain-0.2.2.mcpb), version 0.2.2. Double-click it and choose Install. (Or: Settings > Extensions > Advanced settings > Install Extension.)
2. Add an API key. A key is like a password that lets the tool use an AI company's model. The easiest is one [OpenRouter](https://openrouter.ai/keys) key, which covers every model here. Add a little credit there first: with an empty account, most models won't answer. Or add separate keys for the companies you want.
3. In a chat, say: **"Show my review team."**

Put keys only in that settings form, never in a chat. Set a low spending limit on each key.

Before anything is sent, a small window on your computer shows what goes where. Nothing happens unless you press **Yes**. No answer counts as No. The window opens on that computer, never on your phone. On Linux this needs `zenity`.

## Things you can say

- "Get this reviewed."
- "Have ChatGPT try to prove this wrong."
- "Make Kimi the verifier from now on."
- "Make a role called plain language checker that flags difficult words."
- "Review my work automatically." / "Review every 24 hours." / "Only review when I ask."
- "Delete the holiday plan."
- "What did Mistral say, and do you agree?"

## The team

| Role | What it does | Starts with |
|---|---|---|
| Reviewer | Finds mistakes and gaps | Gemini |
| Verifier | Checks facts, numbers and logic | Mistral |
| Comparator | Solves it alone first, then compares | DeepSeek (Kimi if there is no DeepSeek key) |
| Falsifier | Tries to prove it wrong | (free) |
| Synthesizer | Sums up what the others said | (free) |

Any model can take any role. Models: Gemini, Mistral, DeepSeek, Kimi, ChatGPT, Claude, anything on OpenRouter, or a model on your own computer through Ollama.

## Good to know

- **Your work is sent to the companies whose models review it.** Leave out private details, such as patient or bank information, unless you are allowed to share them. Only a model that runs on your own computer keeps the text there. Ollama also offers cloud models; this tool refuses those.
- **What companies do with the text is up to them.** Through OpenRouter, this tool only allows services that say they don't keep or train on your text. With a company's own key, that company's terms apply, and some free plans train on what you send.
- **Only the newest version is sent.** An earlier version goes along only if you ask for that, and the window says so.
- **Reviewers can't look things up.** They have no internet, so a "verified" fact still needs a real source.
- **Several AIs can be wrong together.** Agreement is not proof.
- **Cost:** a normal review sends one question to each of three models. The daily limit is 60 questions. You can change it, up to 200.
- **One Yes can mean more than one try.** If a service is busy or a reply is cut off, the same text is sent again to the same model without asking you again, up to four times in total per reviewer. Each try counts toward the daily limit and can cost money. Through OpenRouter, a different hosting company may handle a new try, under the same privacy setting.
- **Automatic and scheduled reviews still ask you.** They prepare the review by themselves, then show the window. Nothing is sent until you press Yes. If you say no to a scheduled review, it won't ask about that version again.
- **Scheduled reviews run while the app is open.** To run them at other times, set scheduled mode, then let your computer's scheduler run `node build/server.mjs --run-due` with the same environment variables. It must be able to show a window on your screen. `--list-due` shows what it would ask about.
- Work and feedback are saved as plain text in the `Shared Brain` folder in your home folder. Your settings are in a separate folder, `.shared-brain`.

How it protects you, and what it can't do: [SECURITY.md](SECURITY.md).

## For developers

Needs Node 20 or newer.

```sh
npm install
npm test        # no keys or internet needed
npm run build   # makes shared-brain-<version>.mcpb
```

The SHA-256 of `download/shared-brain-0.2.2.mcpb` is `8d99bb53f6a85c572bacd37955c5c500a17a77fc2e4cf313b5ef453b1c957775`. The README inside it is slightly older than this one. The licenses of the software it contains are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

For other MCP apps, run `node build/server.mjs` over stdio, with the environment variables listed in `manifest.json`.

| File | Job |
|---|---|
| `src/safety.js` | The fixed safety rules |
| `src/confirm.js` | The Yes/No window |
| `src/roles.js` | What each role is asked to do |
| `src/providers.js` | One small adapter per AI company |
| `src/brain.js` | The shared folder and the settings |
| `src/reviews.js` | Runs reviews, challenges and decisions |
| `src/server.js` | The plug-in |

MIT license.
