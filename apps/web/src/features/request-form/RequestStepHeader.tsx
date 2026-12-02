import { CheckIcon, PageHead } from "@dopusk/ui";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useI18n } from "../../lib/i18n";

export interface RequestStepHeaderProps {
  step: 2 | 3;
}

export function RequestStepHeader({ step }: RequestStepHeaderProps) {
  const { t } = useI18n();
  const titleWrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    titleWrapperRef.current?.focus();
  }, [step]);

  const steps = [
    { num: 1, label: t("requestForm.step1Label"), state: "done" as const },
    {
      num: 2,
      label: t("requestForm.step2Label"),
      state: step === 2 ? ("current" as const) : ("done" as const),
    },
    {
      num: 3,
      label: t("requestForm.step3Label"),
      state: step === 3 ? ("current" as const) : ("upcoming" as const),
    },
  ];

  const currentCrumb = step === 2 ? t("requestForm.crumbsStep2") : t("requestForm.crumbsStep3");
  const mobileStepLabel = step === 2 ? t("requestForm.step2Label") : t("requestForm.step3Label");

  return (
    <div ref={titleWrapperRef} tabIndex={-1} className="outline-0">
      <PageHead
        crumbs={
          <>
            <Link to="/catalog">{t("requestForm.crumbsCatalog")}</Link>
            <span aria-hidden="true">/</span>
            <span>{currentCrumb}</span>
          </>
        }
        title={t("requestForm.title")}
        who={
          <>
            <div className="d-only row flex-wrap" style={{ gap: 16 }} aria-live="polite">
              {steps.map((item) => (
                <span key={item.num} className="row" style={{ gap: 8 }}>
                  <span
                    className={
                      item.state === "done"
                        ? "step-nd done"
                        : item.state === "current"
                          ? "step-nd now"
                          : "step-nd next"
                    }
                    aria-hidden="true"
                  >
                    {item.state === "done" ? <CheckIcon size={12} /> : item.num}
                  </span>
                  <span
                    className={
                      item.state === "current"
                        ? "b text-ink"
                        : item.state === "done"
                          ? "text-ink2"
                          : "text-muted"
                    }
                  >
                    {item.label}
                  </span>
                </span>
              ))}
            </div>
            <span className="m-inline b text-ink" aria-live="polite">
              {t("requestForm.stepOfTotal", { step, total: 3 })} · {mobileStepLabel}
            </span>
          </>
        }
      />
    </div>
  );
}
