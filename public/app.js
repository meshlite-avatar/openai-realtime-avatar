// Mounts the MeshLite avatar and starts a conversation from a click.
// The publishable key and avatar ID come from the server (/api/config), read from .env.

const statusLine = document.getElementById("status");
const talkButton = document.getElementById("talk");
const micOffButton = document.getElementById("mic-off");
const log = document.getElementById("log");

function show(text) { statusLine.textContent = text; }

function logEvent(name, detail = "") {
  const item = document.createElement("li");
  item.textContent = `${new Date().toLocaleTimeString()}  ${name}${detail ? `  ${detail}` : ""}`;
  log.prepend(item);
}

// Called by the SDK each time it needs a session token (they last 2 minutes).
async function sessionToken() {
  const response = await fetch("/api/meshlite-session", { method: "POST" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.sessionToken) {
    const error = new Error(body.error?.message || "Could not start the avatar session.");
    error.code = body.error?.code;
    error.retryable = body.error?.retryable === true; // false stops the SDK from retrying a setup error
    show(`${error.code || "ERROR"}: ${error.message}`);
    logEvent("session-token-error", error.code || "");
    throw error;
  }
  return body.sessionToken;
}

async function start() {
  if (!window.MeshLite) return show("The MeshLite SDK did not load. Check your network and the SDK version in index.html.");
  if (!MeshLite.supportsConversation()) show("This browser shows a preview only. Use a recent Chrome, Edge, Safari or Firefox.");

  const config = await (await fetch("/api/config")).json();
  if (!config.publishableKey) return show("Set MESHLITE_PUBLISHABLE_KEY in .env, then restart the server.");

  const avatar = MeshLite.mount({
    container: "#avatar",
    ...(config.avatar ? { avatar: config.avatar } : {}), // empty: your workspace's default avatar
    locale: "en",
    publishableKey: config.publishableKey,
    sessionToken,
    conversation: { language: config.language, responseStyle: "concise", idleTimeout: 30 },
    captions: "overlay",
  });

  // If the face has not loaded after 30 s, say what to check instead of showing "Loading" forever.
  const loadTimer = setTimeout(() => show("The avatar did not load. Set MESHLITE_AVATAR in .env to an avatar identifier from Projects > For developers > Identifiers, then restart the server."), 30000);
  avatar.on("ready", () => { clearTimeout(loadTimer); talkButton.disabled = false; show("Ready. Click “Talk to the avatar” and allow the microphone."); logEvent("ready"); });
  avatar.on("status", (text) => text && show(text));
  avatar.on("error", (message, detail) => { show(`${detail.code}: ${message}`); logEvent("error", detail.code); console.error("MeshLite", detail.code, message); });
  for (const name of ["session-start", "user-turn", "response-start", "response-complete", "idle-pause", "session-resume", "session-end"]) {
    avatar.on(name, (payload) => logEvent(name, payload?.reason || ""));
  }
  avatar.on("state", (state) => { micOffButton.disabled = state.microphone !== "listening"; });

  // Browsers open the microphone only after a click.
  talkButton.addEventListener("click", () => avatar.startConversation());
  micOffButton.addEventListener("click", () => avatar.micOff());
}

start().catch((error) => show(`Could not start: ${error.message}`));
