import { File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

// Rakazo local-only mode.
// - No backend server is contacted. No sign-in.
// - Agents, chats and settings save in a file in this phone's app storage.
// - API keys save in the phone's secure store and are sent only to the
//   provider the user picked (Gemini, or any OpenAI-compatible API).
// - Server-only features (sandbox computer, routines that run while the app
//   is closed, mail/calendar sync) are not present here, honestly.

type Provider = "gemini" | "openai-compatible";
type Msg = { id: string; role: "user" | "assistant"; text: string; at: number };
type Agent = { id: string; name: string; prompt: string; messages: Msg[] };
type Settings = { provider: Provider; model: string; baseUrl: string };
type State = { agents: Agent[]; activeId: string; settings: Settings };

const DEFAULT_STATE: State = {
  agents: [
    {
      id: "agent-1",
      name: "Rakazo",
      prompt:
        "You are Rakazo, a powerful personal AI agent running on the user's phone. Be helpful, direct and capable. Reply in the user's language.",
      messages: [],
    },
  ],
  activeId: "agent-1",
  settings: { provider: "gemini", model: "gemini-2.5-flash", baseUrl: "https://api.openai.com/v1" },
};

function stateFile() {
  return new File(Paths.document, "rakazo-local-state-v1.json");
}
function loadState(): State {
  try {
    const f = stateFile();
    if (f.exists) {
      const parsed = JSON.parse(f.textSync()) as State;
      if (parsed?.agents?.length) return { ...DEFAULT_STATE, ...parsed };
    }
  } catch {}
  return DEFAULT_STATE;
}
function saveState(s: State) {
  try {
    const f = stateFile();
    f.create({ overwrite: true });
    f.writeSync(JSON.stringify(s));
  } catch {}
}

async function callGemini(key: string, model: string, agent: Agent): Promise<string> {
  const contents = agent.messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.text }],
  }));
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: agent.prompt }] },
        contents,
      }),
    },
  );
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message ?? `Gemini error ${res.status}`);
  const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("");
  if (!text) throw new Error("Gemini returned an empty reply.");
  return text;
}

async function callOpenAICompatible(
  key: string,
  baseUrl: string,
  model: string,
  agent: Agent,
): Promise<string> {
  const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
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

export default function LocalHome() {
  const [state, setState] = useState<State>(() => loadState());
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const listRef = useRef<FlatList<Msg>>(null);

  const agent = state.agents.find((a) => a.id === state.activeId) ?? state.agents[0];

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    void SecureStore.getItemAsync(`rakazo-key-${state.settings.provider}`).then((k) =>
      setHasKey(!!k),
    );
  }, [state.settings.provider, showSettings]);

  const patch = (fn: (s: State) => State) => setState((s) => fn(s));

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    const key = await SecureStore.getItemAsync(`rakazo-key-${state.settings.provider}`);
    if (!key) {
      Alert.alert("API key needed", "Add your own API key in Settings first, then send.");
      setShowSettings(true);
      return;
    }
    setInput("");
    const userMsg: Msg = { id: `${Date.now()}`, role: "user", text, at: Date.now() };
    const withUser: Agent = { ...agent, messages: [...agent.messages, userMsg] };
    patch((s) => ({ ...s, agents: s.agents.map((a) => (a.id === agent.id ? withUser : a)) }));
    setBusy(true);
    try {
      const reply =
        state.settings.provider === "gemini"
          ? await callGemini(key, state.settings.model, withUser)
          : await callOpenAICompatible(key, state.settings.baseUrl, state.settings.model, withUser);
      const botMsg: Msg = { id: `${Date.now()}-r`, role: "assistant", text: reply, at: Date.now() };
      patch((s) => ({
        ...s,
        agents: s.agents.map((a) =>
          a.id === agent.id ? { ...a, messages: [...a.messages, botMsg] } : a,
        ),
      }));
    } catch (e: any) {
      Alert.alert("Could not get a reply", String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  function newAgent() {
    const id = `agent-${Date.now()}`;
    patch((s) => ({
      ...s,
      activeId: id,
      agents: [
        ...s.agents,
        { id, name: `Agent ${s.agents.length + 1}`, prompt: DEFAULT_STATE.agents[0].prompt, messages: [] },
      ],
    }));
  }

  async function saveKey() {
    if (!keyInput.trim()) return;
    await SecureStore.setItemAsync(`rakazo-key-${state.settings.provider}`, keyInput.trim());
    setKeyInput("");
    setHasKey(true);
    Alert.alert("Saved", "Your API key is saved on this phone only.");
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Rakazo</Text>
        <Text style={styles.subtitle}>Local · on this phone</Text>
        <View style={{ flex: 1 }} />
        <Pressable style={styles.headerBtn} onPress={newAgent}>
          <Text style={styles.headerBtnText}>+ Agent</Text>
        </Pressable>
        <Pressable style={styles.headerBtn} onPress={() => setShowSettings(true)}>
          <Text style={styles.headerBtnText}>Settings</Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.agentBar}>
        {state.agents.map((a) => (
          <Pressable
            key={a.id}
            onPress={() => patch((s) => ({ ...s, activeId: a.id }))}
            style={[styles.chip, a.id === agent.id && styles.chipActive]}
          >
            <Text style={[styles.chipText, a.id === agent.id && styles.chipTextActive]}>{a.name}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <FlatList
          ref={listRef}
          data={agent.messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {hasKey
                ? "Say something to your agent. Chats save on this phone only."
                : "First add your own API key in Settings (Gemini or any OpenAI-compatible API). Everything saves on this phone only — no server, no sign-in."}
            </Text>
          }
          renderItem={({ item }) => (
            <View style={[styles.bubble, item.role === "user" ? styles.user : styles.bot]}>
              <Text style={styles.bubbleText}>{item.text}</Text>
            </View>
          )}
        />
        {busy ? <ActivityIndicator color="#ff7a1a" style={{ padding: 8 }} /> : null}
        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Message your agent…"
            placeholderTextColor="#8a8a8a"
            multiline
          />
          <Pressable style={styles.send} onPress={send} disabled={busy}>
            <Text style={styles.sendText}>Send</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={showSettings} animationType="slide" onRequestClose={() => setShowSettings(false)}>
        <SafeAreaView style={styles.root}>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
            <Text style={styles.title}>Settings</Text>
            <Text style={styles.note}>
              Everything is saved on this phone. The app does not connect to any Rakazo server.
              Your key goes only to the provider you choose.
            </Text>
            <Text style={styles.label}>Provider</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              {(["gemini", "openai-compatible"] as Provider[]).map((p) => (
                <Pressable
                  key={p}
                  style={[styles.chip, state.settings.provider === p && styles.chipActive]}
                  onPress={() =>
                    patch((s) => ({
                      ...s,
                      settings: {
                        ...s.settings,
                        provider: p,
                        model: p === "gemini" ? "gemini-2.5-flash" : "gpt-4o-mini",
                      },
                    }))
                  }
                >
                  <Text style={[styles.chipText, state.settings.provider === p && styles.chipTextActive]}>
                    {p === "gemini" ? "Gemini" : "OpenAI-compatible"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>Your API key {hasKey ? "(saved on this phone)" : ""}</Text>
            <TextInput
              style={styles.field}
              value={keyInput}
              onChangeText={setKeyInput}
              placeholder={hasKey ? "Paste a new key to replace it" : "Paste your API key"}
              placeholderTextColor="#8a8a8a"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
            <Pressable style={styles.send} onPress={saveKey}>
              <Text style={styles.sendText}>Save key on this phone</Text>
            </Pressable>
            <Text style={styles.label}>Model</Text>
            <TextInput
              style={styles.field}
              value={state.settings.model}
              onChangeText={(model) => patch((s) => ({ ...s, settings: { ...s.settings, model } }))}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {state.settings.provider === "openai-compatible" ? (
              <>
                <Text style={styles.label}>API base URL</Text>
                <TextInput
                  style={styles.field}
                  value={state.settings.baseUrl}
                  onChangeText={(baseUrl) =>
                    patch((s) => ({ ...s, settings: { ...s.settings, baseUrl } }))
                  }
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </>
            ) : null}
            <Text style={styles.label}>Agent name</Text>
            <TextInput
              style={styles.field}
              value={agent.name}
              onChangeText={(name) =>
                patch((s) => ({
                  ...s,
                  agents: s.agents.map((a) => (a.id === agent.id ? { ...a, name } : a)),
                }))
              }
            />
            <Text style={styles.label}>Agent instructions</Text>
            <TextInput
              style={[styles.field, { minHeight: 90, textAlignVertical: "top" }]}
              value={agent.prompt}
              multiline
              onChangeText={(prompt) =>
                patch((s) => ({
                  ...s,
                  agents: s.agents.map((a) => (a.id === agent.id ? { ...a, prompt } : a)),
                }))
              }
            />
            <Pressable
              style={styles.danger}
              onPress={() =>
                patch((s) => ({
                  ...s,
                  agents: s.agents.map((a) => (a.id === agent.id ? { ...a, messages: [] } : a)),
                }))
              }
            >
              <Text style={styles.sendText}>Clear this chat (on this phone)</Text>
            </Pressable>
            <Text style={styles.note}>
              Not in local mode: the sandbox computer, routines that run while the app is closed,
              and mail/calendar sync — those truly need a server, so they are left out instead of
              faked.
            </Text>
            <Pressable style={styles.send} onPress={() => setShowSettings(false)}>
              <Text style={styles.sendText}>Done</Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0b0b0f" },
  header: { flexDirection: "row", alignItems: "center", padding: 16, gap: 8 },
  title: { color: "#fff", fontSize: 24, fontWeight: "800" },
  subtitle: { color: "#9a9aa3", fontSize: 12 },
  headerBtn: { backgroundColor: "#1c1c22", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  headerBtnText: { color: "#fff", fontWeight: "700" },
  agentBar: { maxHeight: 48, paddingHorizontal: 12 },
  chip: { backgroundColor: "#1c1c22", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginRight: 8, height: 36 },
  chipActive: { backgroundColor: "#ff7a1a" },
  chipText: { color: "#cfcfd6", fontWeight: "700" },
  chipTextActive: { color: "#111" },
  empty: { color: "#9a9aa3", fontSize: 15, lineHeight: 22, paddingTop: 40 },
  bubble: { maxWidth: "88%", borderRadius: 18, padding: 12 },
  user: { alignSelf: "flex-end", backgroundColor: "#ff7a1a" },
  bot: { alignSelf: "flex-start", backgroundColor: "#1c1c22" },
  bubbleText: { color: "#fff", fontSize: 16, lineHeight: 22 },
  composer: { flexDirection: "row", gap: 10, padding: 12, alignItems: "flex-end" },
  input: {
    flex: 1, backgroundColor: "#1c1c22", color: "#fff", borderRadius: 18,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, maxHeight: 120,
  },
  send: { backgroundColor: "#ff7a1a", borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12, alignItems: "center" },
  sendText: { color: "#111", fontWeight: "800", fontSize: 15 },
  label: { color: "#fff", fontWeight: "700", fontSize: 15 },
  note: { color: "#9a9aa3", lineHeight: 20 },
  field: { backgroundColor: "#1c1c22", color: "#fff", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  danger: { backgroundColor: "#3a1d1d", borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12, alignItems: "center" },
});
