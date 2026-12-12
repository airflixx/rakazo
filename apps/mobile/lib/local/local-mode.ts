// Local-only mode: the original Rakazo screens/design, with data kept on
// this phone instead of a Rakazo server. No sign-in, no server connection.
// The user adds their own API key (Gemini or any OpenAI-compatible API);
// the key lives in the phone secure store and goes only to that provider.
// Server-only features (sandbox computer, routines while the app is closed,
// mail/calendar sync) honestly report that they need a server.

import { File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";

export type LocalProvider = "gemini" | "openai-compatible";
export type LocalMsg = { id: string; role: "user" | "assistant"; text: string; at: number };
export type LocalAgent = { id: string; name: string; prompt: string; messages: LocalMsg[] };
export type LocalSettings = { provider: LocalProvider; model: string; baseUrl: string };
export type LocalState = { agents: LocalAgent[]; activeId: string; settings: LocalSettings };

export const LOCAL_USER_ID = "local-user";
export const LOCAL_SPACE_ID = "local-space";

const DEFAULT_PROMPT =
  "You are Rakazo, a powerful personal AI agent running on the user's phone. Be helpful, direct and capable. Reply in the user's language.";

export const DEFAULT_LOCAL_STATE: LocalState = {
  agents: [{ id: "agent-1", name: "Rakazo", prompt: DEFAULT_PROMPT, messages: [] }],
  activeId: "agent-1",
  settings: { provider: "gemini", model: "gemini-2.5-flash", baseUrl: "https://api.openai.com/v1" },
};

function stateFile() {
  return new File(Paths.document, "rakazo-local-state-v1.json");
}

export function loadLocalState(): LocalState {
  try {
    const f = stateFile();
    if (f.exists) {
      const parsed = JSON.parse(f.textSync()) as LocalState;
      if (parsed?.agents?.length)
        return {
          ...DEFAULT_LOCAL_STATE,
          ...parsed,
          settings: { ...DEFAULT_LOCAL_STATE.settings, ...parsed.settings },
        };
    }
  } catch {}
  return structuredClone(DEFAULT_LOCAL_STATE);
}

export function saveLocalState(s: LocalState) {
  try {
    const f = stateFile();
    f.create({ overwrite: true });
    f.writeSync(JSON.stringify(s));
  } catch {}
}

export async function getLocalKey(provider: LocalProvider): Promise<string | null> {
  return SecureStore.getItemAsync(`rakazo-key-${provider}`);
}
export async function setLocalKey(provider: LocalProvider, key: string) {
  await SecureStore.setItemAsync(`rakazo-key-${provider}`, key.trim());
}

// ---- live thread events (local replacement for the server stream) ----
export type LocalThreadEvent = {
  id: string;
  createdAt: string;
  botId?: string;
  type: string;
  seq: number;
  runId?: string;
  threadId: string;
  payload: Record<string, unknown>;
};
const threadListeners = new Set<(e: LocalThreadEvent) => void>();
export function onLocalThreadEvent(fn: (e: LocalThreadEvent) => void) {
  threadListeners.add(fn);
  return () => threadListeners.delete(fn);
}
function emit(e: LocalThreadEvent) {
  for (const fn of threadListeners) fn(e);
}

// ---- shapes the original screens expect ----
function botShape(a: LocalAgent) {
  const last = a.messages[a.messages.length - 1];
  const now = new Date(last?.at ?? Date.now()).toISOString();
  return {
    id: a.id,
    spaceId: LOCAL_SPACE_ID,
    ownerId: LOCAL_USER_ID,
    name: a.name,
    title: "",
    description: "",
    instructions: a.prompt,
    color: "#ff7a1a",
    avatarSet: "rakazo",
    notifyOnFinish: false,
    pinned: false,
    sectionId: null,
    archivedAt: null,
    unread: false,
    snoozedUntil: null,
    parentBotId: null,
    memoryScope: null,
    threadId: `thread-${a.id}`,
    preview: last ? last.text.slice(0, 120) : "",
    status: "idle",
    threadStatus: "idle",
    runErrorId: null,
    computerMode: "dedicated",
    updatedAt: now,
    createdAt: now,
    voiceId: null,
    autoSpeak: false,
    modelProvider: null,
    modelId: null,
    modelCredentialId: null,
    thinkingLevel: null,
    teamChatAmbientEnabled: false,
    teamChatRules: "",
    crossSpaceCommunication: false,
    dailyCheckIns: false,
    fleetManagement: false,
    replyMode: "chat",
    conversationMode: "shared",
    disabledBuiltinTools: [],
    webhookConfigured: false,
    spawnKey: null,
  };
}

function meShape(state: LocalState) {
  return {
    userId: LOCAL_USER_ID,
    email: "local@rakazo.app",
    name: "Local",
    spaceId: LOCAL_SPACE_ID,
    isDeploymentOwner: false,
    isAdmin: false,
    needsModel: false,
    defaultProvider: state.settings.provider,
    defaultModel: state.settings.model,
    defaultCredentialId: null,
    hostCredentialProvider: null,
    hostCredentialSource: null,
    computerHost: null,
    canChooseHostComputer: false,
    sandboxProvider: "none",
    avatarStyle: "organic",
    botAvatarSet: "rakazo",
    timezone: null,
    locale: null,
    billingEnabled: false,
    needsSignupSurvey: false,
    ticketBoardEnabled: false,
    phoneCallsEnabled: false,
    labs: [],
    labsAvailable: [],
    navLinks: [],
    paymentWalletProvider: null,
  };
}

function navigationShape(state: LocalState) {
  const bots = state.agents.map(botShape);
  const space = {
    id: LOCAL_SPACE_ID,
    name: "Local",
    isDefault: true,
    hasContent: true,
    canRename: false,
    canDelete: false,
    shared: false,
    hasGuests: false,
    botCount: bots.length,
    bots,
    groups: [],
    externalConversations: [],
    botSections: [],
  };
  return {
    current: {
      id: LOCAL_SPACE_ID,
      name: "Local",
      bots,
      groups: [],
      externalConversations: [],
      botSections: [],
    },
    spaces: [space],
    firstBotDue: false,
  };
}

function threadMessages(a: LocalAgent) {
  return a.messages.map((m, i) => ({
    id: m.id,
    threadId: `thread-${a.id}`,
    seq: i,
    role: m.role === "assistant" ? "bot" : "user",
    blocks: [{ kind: "text", text: m.text }],
    botId: a.id,
    createdAt: new Date(m.at).toISOString(),
  }));
}

function snapshotShape(a: LocalAgent) {
  const messages = threadMessages(a);
  return {
    threadId: `thread-${a.id}`,
    spaceId: LOCAL_SPACE_ID,
    cursor: messages.length - 1,
    messages,
    olderCursor: null,
    botId: a.id,
    run: null,
    activeRuns: [],
  };
}

// ---- provider calls (direct from phone, user's own key) ----
async function callProvider(state: LocalState, agent: LocalAgent): Promise<string> {
  const key = await getLocalKey(state.settings.provider);
  if (!key)
    throw new Error(
      "Add your own API key first: Settings → Local API key (Gemini or any OpenAI-compatible API).",
    );
  if (state.settings.provider === "gemini") {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(state.settings.model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: agent.prompt }] },
          contents: agent.messages.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.text }],
          })),
        }),
      },
    );
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message ?? `Gemini error ${res.status}`);
    const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("");
    if (!text) throw new Error("Gemini returned an empty reply.");
    return text;
  }
  const res = await fetch(`${state.settings.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: state.settings.model,
      messages: [
        { role: "system", content: agent.prompt },
        ...agent.messages.map((m) => ({ role: m.role, content: m.text })),
      ],
    }),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? `API error ${res.status}`);
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error("The API returned an empty reply.");
  return text;
}

const SERVER_ONLY =
  "This needs a Rakazo server, so it is not available in local mode. Everything else runs on this phone with your own API key.";

/** Local replacement for every server RPC. Returns undefined = not handled. */
export async function localRpc(proc: string, body: any = {}): Promise<unknown> {
  const state = loadLocalState();
  const agentById = (id?: string) =>
    state.agents.find((a) => a.id === id) ?? state.agents[0]!;
  switch (proc) {
    case "me":
      return meShape(state);
    case "spaces/list":
      return navigationShape(state);
    case "bots/list":
      return state.agents.map(botShape);
    case "bots/get":
      return botShape(agentById(body?.botId ?? body?.id));
    case "bots/listArchived":
    case "groups/list":
    case "groups/listArchived":
      return [];
    case "bots/create": {
      const id = `agent-${Date.now()}`;
      const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim() : `Agent ${state.agents.length + 1}`;
      const agent: LocalAgent = {
        id,
        name,
        prompt: typeof body?.instructions === "string" && body.instructions ? body.instructions : DEFAULT_PROMPT,
        messages: [],
      };
      state.agents.push(agent);
      state.activeId = id;
      saveLocalState(state);
      return botShape(agent);
    }
    case "onboarding/firstBot":
      return state.agents[0]!.id;
    case "billing/status":
      return { access: true, state: "active", byokInterval: "year", referral: null };
    case "aiConsent/status":
      return { granted: true, uses: body?.uses ?? [] };
    case "aiConsent/decline":
    case "preferences/update":
    case "threads/markRead":
    case "threads/markUnread":
    case "threads/react":
    case "trustedLinkSites/trust":
    case "trustedLinkSites/remove":
      return {};
    case "threads/head": {
      const a = agentById(body?.botId);
      return { threadId: `thread-${a.id}`, cursor: a.messages.length - 1 };
    }
    case "threads/get":
      return snapshotShape(agentById(body?.botId));
    case "threads/messages": {
      const a = agentById(body?.botId);
      return {
        threadId: `thread-${a.id}`,
        messages: threadMessages(a),
        olderCursor: null,
        coveredThroughSeq: a.messages.length - 1,
      };
    }
    case "threads/clear": {
      const a = agentById(body?.botId);
      a.messages = [];
      saveLocalState(state);
      emit({
        id: `e-${Date.now()}`,
        createdAt: new Date().toISOString(),
        botId: a.id,
        type: "thread.cleared",
        seq: 0,
        threadId: `thread-${a.id}`,
        payload: {},
      });
      return {};
    }
    case "threads/send":
    case "threads/sendWithRoutines": {
      const a = agentById(body?.botId);
      const text = typeof body?.text === "string" ? body.text.trim() : "";
      if (!text) throw new Error("Write a message first.");
      const userMsg: LocalMsg = { id: `m-${Date.now()}`, role: "user", text, at: Date.now() };
      a.messages.push(userMsg);
      saveLocalState(state);
      const seq = a.messages.length - 1;
      emit({
        id: `e-${userMsg.id}`,
        createdAt: new Date(userMsg.at).toISOString(),
        botId: a.id,
        type: "thread.message.created",
        seq,
        threadId: `thread-${a.id}`,
        payload: { messageId: userMsg.id, role: "user", blocks: [{ kind: "text", text }] },
      });
      const runId = `run-${Date.now()}`;
      // Reply in the background like a run; the live event updates the screen.
      void (async () => {
        try {
          const reply = await callProvider(loadLocalState(), a);
          const fresh = loadLocalState();
          const fa = fresh.agents.find((x) => x.id === a.id) ?? a;
          const botMsg: LocalMsg = {
            id: `m-${Date.now()}-r`,
            role: "assistant",
            text: reply,
            at: Date.now(),
          };
          fa.messages.push(botMsg);
          saveLocalState(fresh);
          emit({
            id: `e-${botMsg.id}`,
            createdAt: new Date(botMsg.at).toISOString(),
            botId: a.id,
            type: "thread.message.created",
            seq: fa.messages.length - 1,
            runId,
            threadId: `thread-${a.id}`,
            payload: { messageId: botMsg.id, role: "bot", blocks: [{ kind: "text", text: reply }] },
          });
          emit({
            id: `e-${runId}-done`,
            createdAt: new Date().toISOString(),
            botId: a.id,
            type: "run.completed",
            seq: fa.messages.length - 1,
            runId,
            threadId: `thread-${a.id}`,
            payload: {},
          });
        } catch (e: any) {
          const fresh = loadLocalState();
          const fa = fresh.agents.find((x) => x.id === a.id) ?? a;
          const errMsg: LocalMsg = {
            id: `m-${Date.now()}-e`,
            role: "assistant",
            text: String(e?.message ?? e),
            at: Date.now(),
          };
          fa.messages.push(errMsg);
          saveLocalState(fresh);
          emit({
            id: `e-${errMsg.id}`,
            createdAt: new Date(errMsg.at).toISOString(),
            botId: a.id,
            type: "thread.message.created",
            seq: fa.messages.length - 1,
            runId,
            threadId: `thread-${a.id}`,
            payload: {
              messageId: errMsg.id,
              role: "bot",
              blocks: [{ kind: "text", text: errMsg.text }],
            },
          });
        }
      })();
      const send = { taskId: `task-${Date.now()}`, runId, seq };
      return proc === "threads/sendWithRoutines" ? { routineRunIds: [], send } : send;
    }
    case "models/list":
      return [];
    case "models/credentials":
      return [];
    case "models/connect":
    case "models/disconnect":
    case "models/probeOpenAiCompatible":
      throw new Error("Use Settings → Local API key to add your own key on this phone.");
    case "voice/status":
      return { connected: false };
    case "computer/status":
      return { state: "unavailable", controlHolder: null, screenAvailable: false, mode: "dedicated", busyBotName: null };
    case "usage/summary":
    case "usage/limits":
      return {};
    default:
      // Honest local-mode answer for anything server-only; list-shaped reads
      // get an empty list so original screens render their empty state.
      if (/\/(list|listArchived)$/.test(proc)) return [];
      throw new Error(SERVER_ONLY);
  }
}
