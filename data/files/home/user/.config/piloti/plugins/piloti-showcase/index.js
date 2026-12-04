// Piloti Showcase Plugin — demonstrates the plugin context (`ctx`) and `ctx.piloti`
export function activate(ctx) {
  let notesCount = Number(ctx.storage.get("focusCount") ?? 0);

  // 1. Menubar Status Item with persisted click counter & notification
  const status = ctx.menubar.addStatusItem({
    id: "focus-counter",
    label: `✦ ${notesCount}`,
    tooltip: "Piloti Showcase Plugin — click to increment focus check-in",
    onClick() {
      notesCount += 1;
      ctx.storage.set("focusCount", notesCount);
      status.update({ label: `✦ ${notesCount}` });
      ctx.notify({
        summary: "Showcase Check-in",
        body: `Recorded ${notesCount} focus session(s).`,
      });
    },
  });

  // 2. Programmatic still wallpaper registration
  ctx.wallpapers.register({
    id: "showcase-teal-depth",
    name: "Teal Depth (JS Plugin)",
    subtitle: "Programmatic still wallpaper",
    backgroundCss: "linear-gradient(160deg, #07131a 0%, #0d2b36 100%)",
  });

  // 3. Custom Launcher Search Provider
  ctx.launcher.registerProvider({
    id: "showcase-tools",
    search(query) {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      const items = [
        {
          id: "inc",
          title: `Showcase: Check-in (${notesCount})`,
          subtitle: "Increment showcase counter and notify",
          keywords: "showcase check-in focus counter plugin",
        },
        {
          id: "files",
          title: "Showcase: Browse Plugins Folder",
          subtitle: "~/.config/piloti/plugins",
          keywords: "showcase plugins folder browse",
        },
      ];
      return items.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.keywords.toLowerCase().includes(q)
      );
    },
    onSelect(item) {
      if (item.id === "inc") {
        notesCount += 1;
        ctx.storage.set("focusCount", notesCount);
        status.update({ label: `✦ ${notesCount}` });
        ctx.notify({
          summary: "Showcase Check-in",
          body: `Total check-ins: ${notesCount}`,
        });
      } else if (item.id === "files") {
        ctx.piloti.desktop.apps.launch("nautilus");
      }
    },
  });

  // 4. Command Palette Entry
  ctx.commands.register({
    id: "reset-counter",
    title: "Showcase: Reset Check-in Counter",
    keywords: "showcase reset counter plugin",
    run() {
      notesCount = 0;
      ctx.storage.set("focusCount", 0);
      status.update({ label: "✦ 0" });
      ctx.notify({
        summary: "Showcase Reset",
        body: "Focus check-in counter reset to 0.",
      });
    },
  });

  // 5. Periodic subtle clock/heartbeat timer cleaned up automatically
  const timer = setInterval(() => {
    status.update({
      tooltip: `Piloti Showcase (${notesCount} check-ins) · ${new Date().toLocaleTimeString()}`,
    });
  }, 60_000);

  ctx.onCleanup(() => {
    clearInterval(timer);
  });
}

export function deactivate() {
  // Optional teardown hook when disabled or reloaded
}

