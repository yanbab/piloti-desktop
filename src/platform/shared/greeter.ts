/** The login screen's side of greetd (`engine-native/greeter.ts`). */
export {
  authenticateAndStartGreetdSession,
  computeUserInitials,
  detectGreeterRuntime,
  discoverGreeterSessions,
  discoverGreeterUsers,
  finishGreetdGreeter,
  firstBootPending,
  submitFirstBoot,
  wifiSetupNeeded,
  scanWifi,
  connectWifi,
  runGreeterPowerAction,
} from "@/platform/native/greeter";
export type {
  FirstBootResult,
  GreeterSessionOption,
  GreeterUserAccount,
} from "@/platform/native/greeter";
