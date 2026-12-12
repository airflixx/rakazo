import { installConsoleLogger } from "@rakazo/logging/console-logger";
import { installMobileEarlyErrorReporting } from "./lib/platform/monitoring";

// So failures handed to `bestEffort` show in the development console instead of vanishing.
// Release builds keep the logger off: nobody reads a device's console there.
if (__DEV__) installConsoleLogger("mobile");
console.log("BOOT1 index start");
installMobileEarlyErrorReporting(require("expo-secure-store"), require("expo-application"));
console.log("BOOT2 early reporting done");
require("./lib/platform/startup").startMobileStartupWatchdog();
require("./lib/platform/monitoring-bootstrap").startMobileMonitoring();
// Expo's entry registers the root component after the early error handler exists.
console.log("BOOT3 before router entry");
require("expo-router/entry");
console.log("BOOT4 router entry done");
