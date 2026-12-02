import { Button, MoreHorizontalIcon, Panel, PanelBody, PopoverMenu } from "@dopusk/ui";
import type { ReactNode } from "react";
import { useI18n } from "../../lib/i18n";

export interface StepPrimaryAction {
  label: string;
  busyLabel?: string;
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export interface StepActionsProps {
  primary?: StepPrimaryAction;
  onBack?: () => void;
  extra?: ReactNode;
  hint?: string;
}

export function StepActions({ primary, onBack, extra, hint }: StepActionsProps) {
  const { t } = useI18n();
  return (
    <>
      <Panel className="d-only">
        <PanelBody pad>
          <div className="acts">
            {primary ? (
              <Button
                variant="primary"
                size="md"
                busy={primary.busy}
                busyLabel={primary.busyLabel}
                disabled={primary.disabled}
                onClick={primary.onClick}
              >
                {primary.label}
              </Button>
            ) : null}
            {onBack ? (
              <Button variant="tertiary" size="md" onClick={onBack}>
                {t("setup.back")}
              </Button>
            ) : null}
            {extra}
            {hint ? (
              <span className="sm mu" style={{ alignSelf: "center" }}>
                {hint}
              </span>
            ) : null}
          </div>
        </PanelBody>
      </Panel>
      <div className="m-bar">
        {onBack ? (
          <PopoverMenu
            triggerLabel={t("setup.moreActions")}
            trigger={<MoreHorizontalIcon />}
            triggerVariant="icon"
            items={[{ id: "back", label: t("setup.back"), onSelect: onBack }]}
          />
        ) : null}
        {primary ? (
          <Button
            variant="primary"
            size="lg"
            busy={primary.busy}
            busyLabel={primary.busyLabel}
            disabled={primary.disabled}
            onClick={primary.onClick}
          >
            {primary.label}
          </Button>
        ) : null}
      </div>
    </>
  );
}

export interface StepFrameProps {
  children: ReactNode;
  help: ReactNode;
  actions: ReactNode;
}

export function StepFrame({ children, help, actions }: StepFrameProps) {
  return (
    <div className="stack">
      <div className="fcols">
        <div className="stack">{children}</div>
        <aside className="stack">{help}</aside>
      </div>
      {actions}
    </div>
  );
}

export interface HelpPanelProps {
  title: string;
  children: ReactNode;
}

export function HelpPanel({ title, children }: HelpPanelProps) {
  return (
    <Panel>
      <div className="panel-h">
        <h2 className="h2">{title}</h2>
      </div>
      <PanelBody pad>
        <div className="col" style={{ gap: 8 }}>
          {children}
        </div>
      </PanelBody>
    </Panel>
  );
}
