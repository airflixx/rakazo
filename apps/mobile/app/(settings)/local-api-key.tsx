import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SettingsGroup, SettingsRow } from "../../components/settings/settings-group";
import { Checkmark } from "../../components/ui/row-accessories";
import {
  getLocalKey,
  loadLocalState,
  type LocalProvider,
  saveLocalState,
  setLocalKey,
} from "../../lib/local/local-mode";
import { native, useMobileTokens } from "../../lib/native/native";

/** Local mode: your own API key, saved on this phone only. */
export default function LocalApiKey() {
  const tokens = useMobileTokens();
  const [state, setState] = useState(loadLocalState);
  const [keyInput, setKeyInput] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const provider = state.settings.provider;

  useEffect(() => {
    void getLocalKey(provider).then((k) => setHasKey(!!k));
  }, [provider]);

  const patch = (fn: (s: typeof state) => typeof state) =>
    setState((s) => {
      const next = fn(s);
      saveLocalState(next);
      return next;
    });

  async function saveKey() {
    if (!keyInput.trim()) return;
    await setLocalKey(provider, keyInput);
    setKeyInput("");
    setHasKey(true);
    Alert.alert("Saved", "Your API key is saved on this phone only.");
  }

  const field = {
    backgroundColor: tokens.card ?? native.groupedPage,
    color: tokens.foreground,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  } as const;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: native.groupedPage }}
      contentContainerStyle={{ padding: 16, gap: 16 }}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Text style={{ color: tokens.mutedForeground, fontSize: 14, lineHeight: 20 }}>
        Rakazo runs on this phone only — no server, no sign-in. Chats and agents save in local
        storage. Your key goes only to the provider you choose.
      </Text>
      <SettingsGroup accessibilityLabel="Provider">
        {(["gemini", "openai-compatible"] as LocalProvider[]).map((p) => (
          <SettingsRow
            key={p}
            accessibilityRole="button"
            accessibilityLabel={p === "gemini" ? "Gemini" : "OpenAI-compatible"}
            accessibilityState={{ selected: provider === p }}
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
            title={p === "gemini" ? "Gemini" : "OpenAI-compatible"}
            trailing={provider === p ? <Checkmark /> : null}
          />
        ))}
      </SettingsGroup>
      <View style={{ gap: 8 }}>
        <Text style={{ color: tokens.foreground, fontWeight: "700" }}>
          Your API key{hasKey ? " (saved on this phone)" : ""}
        </Text>
        <TextInput
          style={field}
          value={keyInput}
          onChangeText={setKeyInput}
          placeholder={hasKey ? "Paste a new key to replace it" : "Paste your API key"}
          placeholderTextColor={tokens.mutedForeground}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
        <Pressable
          onPress={saveKey}
          style={{
            backgroundColor: tokens.primary,
            borderRadius: 999,
            paddingVertical: 12,
            alignItems: "center",
          }}
        >
          <Text style={{ color: tokens.background, fontWeight: "800" }}>
            Save key on this phone
          </Text>
        </Pressable>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={{ color: tokens.foreground, fontWeight: "700" }}>Model</Text>
        <TextInput
          style={field}
          value={state.settings.model}
          onChangeText={(model) => patch((s) => ({ ...s, settings: { ...s.settings, model } }))}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>
      {provider === "openai-compatible" ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: tokens.foreground, fontWeight: "700" }}>API base URL</Text>
          <TextInput
            style={field}
            value={state.settings.baseUrl}
            onChangeText={(baseUrl) =>
              patch((s) => ({ ...s, settings: { ...s.settings, baseUrl } }))
            }
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      ) : null}
      <Text style={{ color: tokens.mutedForeground, fontSize: 13, lineHeight: 19 }}>
        Not in local mode: the sandbox computer, routines that run while the app is closed, and
        mail/calendar sync — those truly need a server, so they are left out instead of faked.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({});
void styles;
