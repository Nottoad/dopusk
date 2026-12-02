import {
  PageHead,
  Panel,
  PanelBody,
  ProgressSteps,
  SkeletonRows,
  type StepState,
} from "@dopusk/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { meQueryOptions, setupStateQueryOptions } from "../../services";
import { NoAccessState } from "../shell/StateScreens";
import { SetupImportStep } from "./SetupImportStep";
import { SetupPeopleStep } from "./SetupPeopleStep";
import { SetupSignInStep } from "./SetupSignInStep";
import { SetupSummaryStep, type StepLink } from "./SetupSummaryStep";
import { SetupSystemsStep } from "./SetupSystemsStep";
import {
  getCheckedStepStatuses,
  markSetupDeferred,
  SETUP_STEPS,
  type SetupStep,
  type SummaryStepId,
} from "./setupModel";

export interface SetupViewProps {
  step: SetupStep;
  onStepChange: (step: SetupStep) => void;
}

export function stepHref(step: SummaryStepId): StepLink {
  return { to: "/admin/setup", search: { step } };
}

export function SetupView({ step, onStepChange }: SetupViewProps) {
  const { t, locale } = useI18n();
  const meQuery = useQuery(meQueryOptions());
  const isAdmin = meQuery.data?.role === "admin";
  const setupQuery = useQuery({ ...setupStateQueryOptions(), enabled: isAdmin });
  const state = setupQuery.data;
  const statuses = state ? getCheckedStepStatuses(state) : undefined;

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

  const stepState = (id: SetupStep): StepState => {
    if (id === step) return "current";
    if (id === "sign-in") return "done";
    if (id === "summary") return state?.completedAt ? "done" : "upcoming";
    return statuses?.[id] === "done" ? "done" : "upcoming";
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
  const progressSteps = SETUP_STEPS.map((id) => ({
    id,
    label: stepLabel(id),
    state: stepState(id),
  }));

  return (
    <>
      <div className="sr-only" aria-live="polite">
        {t("setup.stepAnnounce", { step: index + 1, label: currentLabel })}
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
                <ProgressSteps steps={progressSteps} ariaLabel={t("setup.stepsAria")} />
              </div>
              <span className="m-inline b">
                {t("setup.stepOf", {
                  step: index + 1,
                  total: SETUP_STEPS.length,
                  label: currentLabel,
                })}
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
          <SetupSignInStep onNext={onNext} />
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
