import * as React from "react";
import { PortalTestButtons } from "@/ui/components/elements/portal-test-buttons";
import { Button } from "@/ui/components/ui/button";
import {
  GroupedForm,
  GroupedFormGroup,
  GroupedFormRow,
  GroupedFormRowControl,
  GroupedFormRowDescription,
  GroupedFormRowLabel,
  GroupedFormRowTitle,
  GroupedFormSection,
  GroupedFormSectionTitle,
} from "@/ui/components/ui/grouped-form";
import { ConfirmDialog } from "@/ui/components/ui/confirm-dialog";
import { CredentialsDialog } from "@/ui/components/ui/credentials-dialog";
import { FileConflictDialog } from "@/ui/components/ui/file-conflict-dialog";
import { FileChangedDialog, UnsavedChangesDialog } from "@/ui/components/ui/unsaved-changes-dialog";
import { useSystemBackends, useWindowActions } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";

// On demand: the login screen is large, and one section of this page.
const LoginScreenApp = React.lazy(() =>
  import("@/ui/apps/login/LoginScreenApp").then((m) => ({ default: m.LoginScreenApp }))
);

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <GroupedFormRow>
      <GroupedFormRowLabel>
        <GroupedFormRowTitle>{title}</GroupedFormRowTitle>
        {hint && <GroupedFormRowDescription>{hint}</GroupedFormRowDescription>}
      </GroupedFormRowLabel>
      <GroupedFormRowControl className="flex flex-wrap items-center gap-1.5">{children}</GroupedFormRowControl>
    </GroupedFormRow>
  );
}

/** Every dialog the shell can show, opened on demand. */
export function DialogsPage() {
  const { lockSession, requestPowerAction, pushNotification } = useSystemBackends();
  const { setAboutOpen } = useWindowActions();
  const [shown, setShown] = React.useState<
    "unsaved" | "changed" | "confirm" | "conflict" | "credentials" | "login" | null
  >(null);
  const close = () => setShown(null);
  const action = (label: string, onClick: () => void) => (
    <Button size="sm" variant="secondary" onClick={onClick}>
      {label}
    </Button>
  );

  return (
    <GroupedForm>
      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Portals")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <GroupedFormRow>
            <PortalTestButtons />
          </GroupedFormRow>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Session")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <Row title={_("Login screen")} hint={_("A preview, shown below")}>
            {action(shown === "login" ? _("Hide") : _("Show"), () => setShown(shown === "login" ? null : "login"))}
          </Row>
          <Row title={_("Lock Screen")}>{action(_("Show"), () => lockSession())}</Row>
          <Row title={_("Power")} hint={_("Confirming really ends the session on Linux")}>
            {action(_("Log Out…"), () => requestPowerAction("logout"))}
            {action(_("Restart…"), () => requestPowerAction("restart"))}
            {action(_("Turn Off…"), () => requestPowerAction("poweroff"))}
          </Row>
        </GroupedFormGroup>
      </GroupedFormSection>

      <GroupedFormSection>
        <GroupedFormSectionTitle>{_("Shell and apps")}</GroupedFormSectionTitle>
        <GroupedFormGroup>
          <Row title={_("About Computer")}>{action(_("Show"), () => setAboutOpen(true))}</Row>
          <Row title={_("Unsaved changes")}>{action(_("Show"), () => setShown("unsaved"))}</Row>
          <Row title={_("File Changed on Disk")}>{action(_("Show"), () => setShown("changed"))}</Row>
          <Row title={_("Confirm")}>{action(_("Show"), () => setShown("confirm"))}</Row>
          <Row title={_("File conflict")}>{action(_("Show"), () => setShown("conflict"))}</Row>
          <Row title={_("Credentials")}>{action(_("Show"), () => setShown("credentials"))}</Row>
          <Row title={_("Notification")}>
            {action(_("Normal"), () =>
              pushNotification({ appName: "Piloti", summary: _("Test notification"), body: _("A normal notification.") }),
            )}
            {action(_("Urgent"), () =>
              pushNotification({
                appName: "Piloti",
                summary: _("Test notification"),
                body: _("An urgent notification."),
                urgency: "critical",
              }),
            )}
          </Row>
        </GroupedFormGroup>
      </GroupedFormSection>

      {shown === "login" && (
        <div className="relative flex h-[32rem] shrink-0 flex-col overflow-hidden">
          <React.Suspense fallback={null}>
            <LoginScreenApp />
          </React.Suspense>
        </div>
      )}
      {/* These cover the window they are in. */}
      {shown === "unsaved" && <UnsavedChangesDialog onSave={close} onDiscard={close} onCancel={close} />}
      {shown === "changed" && <FileChangedDialog onOverwrite={close} onReload={close} onCancel={close} />}
      {shown === "confirm" && (
        <ConfirmDialog
          title={_("Delete item?")}
          description={_("This action cannot be undone.")}
          confirmLabel={_("Delete")}
          destructive
          onConfirm={close}
          onCancel={close}
        />
      )}
      {shown === "conflict" && (
        <FileConflictDialog
          conflictNames={["Notes.txt"]}
          action="copy"
          onResolve={close}
          onCancel={close}
        />
      )}
      {shown === "credentials" && (
        <CredentialsDialog
          location="smb://files.example.local/shared"
          fields={["user", "domain", "password"]}
          allowAnonymous
          onSubmit={close}
          onCancel={close}
        />
      )}
    </GroupedForm>
  );
}
