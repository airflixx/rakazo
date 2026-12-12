import { installConsoleLogger } from "@rakazo/logging/console-logger";
import { installMobileEarlyErrorReporting } from "./lib/platform/monitoring";

// So failures handed to `bestEffort` show in the development console instead of vanishing.
// Release builds keep the logger off: nobody reads a device's console there.
if (__DEV__) installConsoleLogger("mobile");
installMobileEarlyErrorReporting(require("expo-secure-store"), require("expo-application"));
require("./lib/platform/startup").startMobileStartupWatchdog();
require("./lib/platform/monitoring-bootstrap").startMobileMonitoring();
// Activate the default locale before the root layout renders: Lingui's
// I18nProvider renders null until i18n.activate() has run, and Metro's
// inlineRequires defers the layout's imports, so without this eager require
// the app hangs on a blank screen (LayoutContent never mounts).
require("./lib/i18n/i18n");
// Expo's entry registers the root component after the early error handler exists.
require("expo-router/entry");
