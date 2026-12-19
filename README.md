# OpenAI Realtime avatar starter

Add a talking avatar to an OpenAI Realtime voice agent in the browser: a realistic face that moves its lips with the GPT Realtime voice, made with [MeshLite](https://meshlite.io).

- **What it is:** one small Node.js server (no dependencies) and one web page. The page shows a MeshLite avatar. Your visitor talks to it with the microphone, and it answers with an OpenAI Realtime voice.
- **Where the face runs:** in the visitor's own browser. No video server and no GPU on your side.
- **Where OpenAI is connected:** in the MeshLite Console, with your own OpenAI key. You do not write OpenAI code. Your OpenAI key stays in the MeshLite vault and never reaches a browser.
- **What it costs:** the MeshLite Free plan needs no card; OpenAI bills you separately for the voice and the model, on your own key.

```mermaid
flowchart LR
  P[Your page<br/>public/] -- POST /api/meshlite-session --> S[Your server<br/>server.js]
  S -- secret key --> M[MeshLite API]
  M -- session token, 2 min --> S --> P
  P -- MeshLite.mount --> F[Avatar in the browser]
  F <-- voice --> O[OpenAI Realtime<br/>your key, connected in the Console]
```

## Run it (about 5 minutes)

You need Node.js 18 or later and a free MeshLite account: [sign up](https://console.meshlite.io/console?plan=free#signup) (no card).

1. **Create a test project.** In the [Console](https://console.meshlite.io/console), open **Projects**, click **New project** and enter `http://localhost:3000`. It shows as a **Test site**.
2. **Create keys.** In the project, open **For developers** > **API keys** > **Create a key**. Create a test publishable key (`ml_pk_test_...`) and a test secret key (`ml_sk_test_...`). Under **Identifiers**, copy the avatar identifier (`av-...`).
3. **Connect OpenAI.** Open **Services**, click **Connect** next to OpenAI and paste an OpenAI API key. Tip: in OpenAI, create a project for MeshLite, set its monthly budget, then create a project key. Then choose OpenAI as your avatar's **Brain** and pick one of its voices. (Azure OpenAI Realtime works the same way: enter the resource endpoint, the Realtime deployment name and the key.)
4. **Add your keys.** Clone or download this repository, open a terminal in its folder, then:
   ```sh
   cp .env.example .env        # Windows: copy .env.example .env
   ```
   Open `.env` and paste your keys and the avatar identifier. Never commit `.env`.
5. **Start it.**
   ```sh
   npm install
   npm start
   ```
   Open http://localhost:3000, click **Talk to the avatar** and allow the microphone.

The avatar's personality (what it knows and how it speaks) is in the Console: **Library** > **Personalities**. Every account also gets 10 minutes of MeshLite voice a day to help during setup; after that, the avatar speaks through your provider.

## Files

| File | What it does |
|---|---|
| `server.js` | Serves the page. `POST /api/meshlite-session` asks MeshLite for a session token with your secret key and returns `{ sessionToken }`. `GET /api/config` gives the page the publishable key and avatar ID. `GET /api/health` lists missing settings. |
| `public/index.html` | The page. Loads the MeshLite SDK from `console.meshlite.io` with a pinned version (1.11.77). |
| `public/app.js` | Calls `MeshLite.mount(...)`, starts the conversation from a click, shows status and session events. |
| `.env.example` | The settings to copy into `.env`. |
| `test/server.test.mjs` | Tests for the server. They never call MeshLite or OpenAI. |

The session route is public: before you go live, rate-limit it (the server has a simple limit of 10 tokens per visitor IP address per minute) or put it behind your own sign-in. Each conversation counts toward your plan's simultaneous conversations.

## What was tested

- `npm install`, `npm run check` (syntax) and `npm test` (7 tests) pass on Node.js 22.
- With no keys, `GET /api/health` lists the missing settings, and `POST /api/meshlite-session` returns `CONFIG_MISSING`.
- On December 19, 2026, with real test keys in Chrome on macOS: the server got a session token, the face loaded (`ready`), and two spoken questions got spoken answers with captions and lip sync (`user-turn`, `response-start`, `response-complete`). The voice was the one set for that avatar in the Console; this run did not switch it to OpenAI Realtime.

## If something does not work

| Message | What to do |
|---|---|
| `CONFIG_MISSING` | Fill in `.env`, then restart `npm start`. |
| `ORIGIN_MISMATCH` | Open the page at the address in `MESHLITE_ORIGIN` (port included). |
| `ORIGIN_NOT_ALLOWED` | `MESHLITE_ORIGIN` is not the address of a project in your keys' environment. Check the port. |
| `ENVIRONMENT_MISMATCH` | Use two test keys, or two live keys. Do not mix them. |
| `KEY_INVALID` | The key is wrong or revoked. Create a new one in **For developers**. |
| `AVATAR_NOT_ALLOWED` | The avatar ID is wrong or not on your plan. Copy it again from **For developers** > **Identifiers**. |
| "The avatar did not load" (after 30 s) | Set `MESHLITE_AVATAR` in `.env` to an identifier from **For developers** > **Identifiers**, then restart. |
| `VOICE_PROVIDER_REQUIRED` / `PROVIDER_NOT_CONNECTED` | Connect OpenAI under **Services** and choose it as the avatar's **Brain**. |
| `TOKEN_EXPIRED` in the events, then the talk goes on | Normal after the page sat open: tokens last 2 minutes and the SDK asks your server for a new one by itself. |
| `CONCURRENCY_LIMIT` | All your plan's simultaneous conversations are in use. |

## Good to know

- A conversation through OpenAI Realtime in the Console lasts up to 30 minutes.
- Conversation languages in this SDK: English (`en`), French (`fr`) and Mandarin Chinese (`zh-CN`). Change `LANGUAGE` in `server.js`.
- **Already run your Realtime model in LiveKit Agents or Pipecat?** Keep your agent and add the face with [livekit-plugins-meshlite](https://github.com/meshlite-avatar/livekit-plugins-meshlite) or [pipecat-meshlite](https://github.com/meshlite-avatar/pipecat-meshlite).
- **No server at all?** In the Console, a project gives a code to paste into any page, with no keys.

## Going live

In **Projects**, create a project with your `https://` address, create live keys, and put them and the new `MESHLITE_ORIGIN` in your server's environment. No code change is needed. The Free plan goes live on one site with the MeshLite watermark; paid plans remove it. See [plans and prices](https://meshlite.io/ai-avatar-pricing).

## Links

- [OpenAI Realtime avatar guide](https://meshlite.io/openai-realtime-avatar) · [Azure OpenAI Realtime avatar](https://meshlite.io/azure-openai-realtime-avatar)
- [Developer docs](https://meshlite.io/docs) · [Guide for AI coding agents](https://meshlite.io/llms.txt)
- [Console](https://console.meshlite.io/console) · [Pricing](https://meshlite.io/ai-avatar-pricing)

## License

MIT. See [LICENSE](LICENSE).

OpenAI is a trademark of its owner. This project is not affiliated with OpenAI.
