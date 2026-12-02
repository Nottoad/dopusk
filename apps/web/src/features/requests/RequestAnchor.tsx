import type { RequestListItem } from "@dopusk/contract";
import { Avatar, SystemMark, UserPlusIcon } from "@dopusk/ui";
import { getAvatarKind, type TranslatorFn } from "./requestFormatters";

function UserMinusIcon({ size = 16 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" fill="none">
      <circle cx="6" cy="5.5" r="2.2" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M2.2 13C2.5 10.8 4 9.5 6 9.5C8 9.5 9.5 10.8 9.8 13M10 8H14"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="square"
      />
    </svg>
  );
}

export function RequestAnchor({
  request,
  tab,
  t,
}: {
  request: RequestListItem;
  tab: "sent" | "forMe" | "all";
  t: TranslatorFn;
}) {
  if (request.kind === "onboarding") {
    return (
      <span className="request-anchor" title={t("requests.typeOnboarding")}>
        <span className="sys" aria-hidden="true">
          <UserPlusIcon size={16} />
        </span>
      </span>
    );
  }

  if (request.kind === "offboarding") {
    return (
      <span className="request-anchor" title={t("requests.typeOffboarding")}>
        <span className="sys" aria-hidden="true">
          <UserMinusIcon size={16} />
        </span>
      </span>
    );
  }

  const systems = request.systems;
  if (!systems || systems.length === 0) {
    const anchorPerson = tab === "forMe" ? request.author : request.beneficiary;
    return (
      <span className="request-anchor">
        <Avatar seed={anchorPerson.login} kind={getAvatarKind(anchorPerson)} size={32} />
      </span>
    );
  }

  const visibleSystems = systems.slice(0, 2);
  const totalCount = Math.max(request.systemsCount ?? visibleSystems.length, visibleSystems.length);
  const extraCount = Math.max(0, totalCount - visibleSystems.length);
  const firstSystem = visibleSystems[0];

  if (visibleSystems.length === 1 && extraCount === 0 && firstSystem) {
    return (
      <span className="request-anchor" title={firstSystem.name}>
        <SystemMark
          name={firstSystem.name}
          code={firstSystem.code}
          mark={firstSystem.mark}
          iconAt={firstSystem.iconAt}
          size={32}
        />
      </span>
    );
  }

  const names = visibleSystems.map((sys) => sys.name).join(", ");
  const title =
    extraCount > 0 ? t("requests.systemsAndMore", { systems: names, count: extraCount }) : names;

  return (
    <span className="request-anchor" title={title}>
      <span className="request-anchor-stack" aria-hidden="true">
        {visibleSystems.map((sys) => (
          <SystemMark
            key={sys.code}
            name={sys.name}
            code={sys.code}
            mark={sys.mark}
            iconAt={sys.iconAt}
            size={24}
          />
        ))}
      </span>
      {extraCount > 0 ? <span className="cnt request-anchor-more">+{extraCount}</span> : null}
    </span>
  );
}
