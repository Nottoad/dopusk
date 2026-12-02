import { formatNumber } from "@dopusk/i18n";
import { PageHead, Panel, PanelBody, SkeletonRows } from "@dopusk/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { adminSettingsQueryOptions, meQueryOptions, setupStateQueryOptions } from "../../services";
import { NoAccessState } from "../shell/StateScreens";
import { SetupImportStep } from "./SetupImportStep";
import { SetupPeopleStep } from "./SetupPeopleStep";
import { SetupSignInStep } from "./SetupSignInStep";
import { SetupSteps } from "./SetupSteps";
import { SetupSummaryStep, type StepLink } from "./SetupSummaryStep";
import { SetupSystemsStep } from "./SetupSystemsStep";
import {
  getIncompleteStepHints,
  getSetupStepStatuses,
  isSignInStepConfirmed,
  isSignInStepDone,
  markSetupDeferred,
  SETUP_CONFIG_STEPS,
  SETUP_STEPS,
  type SetupStep,
  type SetupStepHint,
  type SummaryStepId,
} from "./setupModel";

export interface SetupViewProps {
  step: SetupStep;
  onStepChange: (step: SetupStep) => void;
}

function stepHref(step: SummaryStepId): StepLink {
  return { to: "/admin/setup", search: { step } };
}

export function SetupView({ step, onStepChange }: SetupViewProps) {
  const { t, locale } = useI18n();
  const meQuery = useQuery(meQueryOptions());
  const isAdmin = meQuery.data?.role === "admin";
  const setupQuery = useQuery({ ...setupStateQueryOptions(), enabled: isAdmin });
  const settingsQuery = useQuery({ ...adminSettingsQueryOptions(), enabled: isAdmin });
  const state = setupQuery.data;
  const signInInput = {
    settingsRevision: settingsQuery.data?.revision,
    confirmed: isSignInStepConfirmed(),
  };
  const statuses = state ? getSetupStepStatuses(state, signInInput) : undefined;
  const signInDone = isSignInStepDone(signInInput);
  const signInOpen = (settingsQuery.data !== undefined || signInInput.confirmed) && !signInDone;
  const rawHints = getIncompleteStepHints(state, signInInput);

  const stepLabel = (id: SetupStep): string => {
    switch (id) {
      case "sign-in":
        return t("setup.step.signIn");
      case "systems":
        return t("setup.step.systems");
      case "import":
        return t("setup.step.import");
      case "people":
        return t("setup.step.people");
      case "summary":
        return t("setup.step.summary");
    }
  };

  const formatHint = (hint: SetupStepHint): string => {
    switch (hint.kind) {
      case "sign-in-unconfirmed":
        return t("setup.hint.signIn");
      case "no-systems":
        return t("setup.hint.systemsNone");
      case "systems-not-ready":
        return t("setup.hint.systemsNotReady", {
          ready: formatNumber(hint.ready, locale),
          total: formatNumber(hint.total, locale),
        });
      case "empty-catalog":
        return t("setup.hint.importEmpty");
      case "need-second-admin":
        return t("setup.hint.needSecondAdmin");
      case "without-owners":
        return t("setup.hint.withoutOwners", { count: formatNumber(hint.count, locale) });
    }
  };

  const stepDone = (id: SummaryStepId): boolean => {
    if (id === "sign-in") return signInDone;
    return statuses?.[id] === "done";
  };

  const index = SETUP_STEPS.indexOf(step);
  const previous = SETUP_STEPS[index - 1];
  const next = SETUP_STEPS[index + 1];
  const onBack = previous ? () => onStepChange(previous) : undefined;
  const onNext = () => {
    if (next) onStepChange(next);
  };

  if (meQuery.data && !isAdmin) {
    return <NoAccessState requiredAccess="admin" />;
  }
  if (setupQuery.error instanceof ApiError && setupQuery.error.is("forbidden")) {
    return (
      <NoAccessState
        requiredAccess="admin"
        description={getErrorDisplay(setupQuery.error, locale).description}
      />
    );
  }

  const currentLabel = stepLabel(step);
  const configIndex = step === "summary" ? -1 : SETUP_CONFIG_STEPS.indexOf(step);
  const progressSteps = SETUP_CONFIG_STEPS.map((id) => {
    const hints = rawHints[id].map(formatHint);
    return {
      id,
      label: stepLabel(id),
      done: stepDone(id),
      current: id === step,
      hint: hints.length > 0 ? hints.join(" · ") : undefined,
    };
  });

  return (
    <>
      <div className="sr-only" aria-live="polite">
        {configIndex >= 0
          ? t("setup.stepAnnounce", { step: configIndex + 1, label: currentLabel })
          : currentLabel}
      </div>
      <div className="stack">
        <PageHead
          crumbs={
            <>
              <Link to="/admin/settings">{t("setup.crumbsSection")}</Link>
              <span aria-hidden="true">/</span>
              <span>{t("setup.title")}</span>
            </>
          }
          title={t("setup.title")}
          lead={t("setup.lead")}
          who={
            <div style={{ flex: "1 1 100%", color: "var(--ink)" }}>
              <div className="setup-steps d-only">
                <SetupSteps
                  steps={progressSteps}
                  summary={{
                    label: t("setup.step.summary"),
                    done: Boolean(state?.completedAt),
                    current: step === "summary",
                  }}
                  ariaLabel={t("setup.stepsAria")}
                />
              </div>
              <span className="m-inline b">
                {configIndex >= 0
                  ? t("setup.stepOf", {
                      step: configIndex + 1,
                      total: SETUP_CONFIG_STEPS.length,
                      label: currentLabel,
                    })
                  : currentLabel}
              </span>
            </div>
          }
          actions={
            <Link to="/" className="btn t" onClick={markSetupDeferred}>
              {t("setup.notNow")}
            </Link>
          }
        />

        {meQuery.isPending ? (
          <Panel>
            <PanelBody>
              <SkeletonRows rows={4} />
            </PanelBody>
          </Panel>
        ) : step === "sign-in" ? (
          <SetupSignInStep onNext={onNext} open={signInOpen} />
        ) : step === "systems" ? (
          <SetupSystemsStep
            onNext={onNext}
            onBack={() => onBack?.()}
            open={statuses?.systems === "open"}
          />
        ) : step === "import" ? (
          <SetupImportStep
            onNext={onNext}
            onBack={() => onBack?.()}
            open={statuses?.import === "open"}
          />
        ) : step === "people" ? (
          <SetupPeopleStep
            onNext={onNext}
            onBack={() => onBack?.()}
            open={statuses?.people === "open"}
          />
        ) : (
          <SetupSummaryStep
            state={state}
            loading={setupQuery.isLoading}
            error={setupQuery.error}
            onRetry={() => void setupQuery.refetch()}
            onBack={() => onBack?.()}
            stepHref={stepHref}
          />
        )}
      </div>
    </>
  );
}
