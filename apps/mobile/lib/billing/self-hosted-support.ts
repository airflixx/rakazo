import { t } from "@lingui/core/macro";
import { bestEffort } from "@rakazo/logging/best-effort";
import * as SecureStore from "expo-secure-store";
import { Alert } from "react-native";
import { currentApiBase } from "../api/api";
import { usesCustomApiBase } from "../api/endpoint";

const ASKED_KEY = "rakazo.self-hosted-support-asked";

let asked = false;

export function selfHosted(): boolean {
  return usesCustomApiBase(currentApiBase());
}

export function showSelfHostedSupport(): void {
  // Rakazo is free: no paid support tiers. Keep a one-line free note.
  Alert.alert(t`Rakazo is free`, t`Rakazo is free to self-host. Bring your own AI key and you're set.`, [
    { text: t`OK`, style: "cancel" },
  ]);
}

/**
 * Asks a self-hosted server's user once per device; Settings keeps the way back. Resolves true
 * when it asked. A failed read leaves the offer for a later inbox visit.
 */
export async function offerSelfHostedSupportOnce(isActive: () => boolean): Promise<boolean> {
  if (asked || !selfHosted()) return false;
  asked = true;
  const stored = await bestEffort(
    "self-hosted support read",
    SecureStore.getItemAsync(ASKED_KEY).then((value) => value ?? ""),
  );
  if (stored === "1") return false;
  if (stored === undefined || !isActive()) {
    asked = false;
    return false;
  }
  showSelfHostedSupport();
  // A failed save only means asking once more after a restart.
  await bestEffort("self-hosted support save", SecureStore.setItemAsync(ASKED_KEY, "1"));
  return true;
}

/** Test-only: forget the in-process offer. */
export function resetSelfHostedSupportForTests(): void {
  asked = false;
}
