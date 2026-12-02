import { CheckIcon, XIcon } from "./Icons";

export type StepState = "done" | "current" | "upcoming" | "error";

export interface ProgressStep {
  id: string;
  label: string;
  caption?: string;
  state: StepState;
}

export interface ProgressStepsProps {
  steps: readonly ProgressStep[];
  ariaLabel?: string;
}

const NODE_CLASS: Record<StepState, string> = {
  done: "nd d",
  current: "nd n",
  upcoming: "nd",
  error: "nd e",
};

export function ProgressSteps({ steps, ariaLabel }: ProgressStepsProps) {
  return (
    <ol className="stp" aria-label={ariaLabel}>
      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        const lineDone = step.state === "done";
        return (
          <li key={step.id}>
            <div className="rail">
              <span className={NODE_CLASS[step.state]} aria-hidden="true">
                {step.state === "done" ? <CheckIcon size={10} /> : null}
                {step.state === "error" ? <XIcon size={10} /> : null}
              </span>
              {!isLast ? <span className={lineDone ? "ln d" : "ln"} aria-hidden="true" /> : null}
            </div>
            <div className="col" style={{ gap: 4 }}>
              <span className={step.state === "current" ? "b" : undefined}>{step.label}</span>
              {step.caption ? <span className="sm mu">{step.caption}</span> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const SEG_CLASS: Record<StepState, string | undefined> = {
  done: "d",
  current: "n",
  error: "e",
  upcoming: undefined,
};

export function MiniProgress({
  states,
  ariaLabel,
}: {
  states: readonly StepState[];
  ariaLabel?: string;
}) {
  return (
    <span className="seg" role="img" aria-label={ariaLabel}>
      {states.map((st, idx) => (
        <i key={idx} className={SEG_CLASS[st]} />
      ))}
    </span>
  );
}
