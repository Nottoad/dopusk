import type { TranslationKey } from "@dopusk/i18n";
import { Button } from "@dopusk/ui";
import { useI18n } from "../../lib/i18n";
import { DEMO_PERSONAS, type DemoPersona } from "./demo";

const PERSONA_LABEL: Record<DemoPersona, TranslationKey> = {
  employee: "demo.persona.employee",
  owner: "demo.persona.owner",
  admin: "demo.persona.admin",
};

export interface DemoSignInProps {
  busyPersona?: DemoPersona;
  onChoose: (persona: DemoPersona) => void;
}

export function DemoSignIn({ busyPersona, onChoose }: DemoSignInProps) {
  const { t } = useI18n();
  return (
    <fieldset className="demo-personas">
      <legend className="b">{t("demo.signInAs")}</legend>
      {DEMO_PERSONAS.map((persona) => (
        <Button
          key={persona}
          variant="secondary"
          size="md"
          busy={busyPersona === persona}
          busyLabel={t("common.sending")}
          disabled={busyPersona !== undefined && busyPersona !== persona}
          onClick={() => onChoose(persona)}
        >
          {t(PERSONA_LABEL[persona])}
        </Button>
      ))}
    </fieldset>
  );
}
