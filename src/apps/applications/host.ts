/**
 * What the Applications app needs from whoever runs it: the shell's contexts,
 * or (in its own process) what it asks of the shell over the module channel.
 */
export interface ApplicationsNotification {
  appName: string;
  summary: string;
  body: string;
  urgency?: "low" | "normal" | "critical";
  /** An app to offer opening, with a button. */
  launch?: string;
}

export interface ApplicationsHost {
  useApps(): {
    getAppIconUrl: (appIdOrName: string | undefined) => string | undefined;
    refreshApps: () => void;
  };
  useActions(): {
    launchApp: (appId: string, options?: { payload?: string }) => void;
    notify: (notification: ApplicationsNotification) => void;
    setBadgeCount: (count: number) => void;
    setProgress: (progress: number | null | undefined) => void;
  };
}

