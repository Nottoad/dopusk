import type { EntitlementHolder } from "@dopusk/contract";
import { formatDate, selectPlural } from "@dopusk/i18n";
import { Avatar, EmptyState, SkeletonRows } from "@dopusk/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useCallback } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { catalogDetailQueryOptions, entitlementHoldersQueryOptions } from "../../services";
import { ShowMoreButton } from "../lists/ShowMoreButton";
import { useInfiniteList } from "../lists/useInfiniteList";
import { BlockErrorState } from "../shell/StateScreens";
import { CatalogSidePanel } from "./CatalogSidePanel";

export interface HoldersPanelProps {
  entitlementId: number | null;
  onClose: () => void;
}

export function HoldersPanel({ entitlementId, onClose }: HoldersPanelProps) {
  const { t, locale } = useI18n();
  const open = entitlementId !== null;
  const getHolderKey = useCallback((holder: EntitlementHolder) => holder.grantId, []);

  const detailQuery = useQuery({
    ...catalogDetailQueryOptions(entitlementId ?? 1),
    enabled: open,
  });

  const {
    query: holdersQuery,
    items: holders,
    canLoadMore,
  } = useInfiniteList({
    getOptions: (cursor) =>
      entitlementHoldersQueryOptions(entitlementId ?? 1, cursor ? { cursor } : undefined),
    getItemKey: getHolderKey,
    enabled: open,
  });

  const detail = detailQuery.data;

  const countLabel =
    detail?.holdersCount !== undefined
      ? selectPlural(detail.holdersCount, locale, {
          one: t("catalog.holders.countOne", { count: detail.holdersCount }),
          few: t("catalog.holders.countFew", { count: detail.holdersCount }),
          other: t("catalog.holders.countOther", { count: detail.holdersCount }),
        })
      : undefined;

  const subtitle = detail ? `${detail.name}${countLabel ? ` · ${countLabel}` : ""}` : countLabel;

  const originLabel = (origin: EntitlementHolder["origin"]): string => {
    switch (origin) {
      case "request":
        return t("catalog.holders.originRequest");
      case "import":
        return t("catalog.holders.originImport");
      case "bootstrap":
        return t("catalog.holders.originBootstrap");
    }
  };

  const isForbidden =
    (holdersQuery.error instanceof ApiError && holdersQuery.error.is("forbidden")) ||
    (detail && !detail.holdersVisible);

  return (
    <CatalogSidePanel
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      title={t("catalog.holders.title")}
      subtitle={subtitle}
      closeLabel={t("common.close")}
      footer={
        entitlementId !== null ? (
          <div className="col" style={{ gap: 8 }}>
            {holdersQuery.isFetchNextPageError ? (
              <span className="sm err-tx">
                {getErrorDisplay(holdersQuery.error, locale).description}
              </span>
            ) : null}
            <div className="row justify-between" style={{ gap: 12 }}>
              <Link
                to={"/catalog/$id" as "/"}
                params={{ id: String(entitlementId) } as never}
                className="btn s m"
                onClick={onClose}
              >
                {t("catalog.holders.openPage")}
              </Link>
              <ShowMoreButton
                hasMore={canLoadMore}
                isFetchingNextPage={holdersQuery.isFetchingNextPage}
                isFetchNextPageError={holdersQuery.isFetchNextPageError}
                onLoadMore={() => void holdersQuery.fetchNextPage()}
              />
            </div>
          </div>
        ) : undefined
      }
    >
      {holdersQuery.isLoading ? (
        <SkeletonRows rows={4} />
      ) : isForbidden ? (
        <EmptyState
          variant="inline"
          title={t("state.noAccessTitle")}
          description={t("catalog.holders.forbidden")}
        />
      ) : holdersQuery.isError && !holdersQuery.data ? (
        <BlockErrorState
          description={getErrorDisplay(holdersQuery.error, locale).description}
          onRetry={() => void holdersQuery.refetch()}
        />
      ) : holders.length === 0 ? (
        <p className="mu">{t("catalog.holders.empty")}</p>
      ) : (
        <div className="pnl-rows">
          {holders.map((holder) => (
            <div key={holder.grantId} className="pnl-row">
              <Avatar
                seed={holder.person.login}
                kind={
                  holder.person.kind === "service"
                    ? "service"
                    : holder.person.kind === "guest"
                      ? "external"
                      : "person"
                }
                size={32}
              />
              <div className="col min-w-0 flex-1">
                <div className="row" style={{ gap: 8 }}>
                  <Link
                    to={"/people/$id" as "/"}
                    params={{ id: String(holder.person.id) } as never}
                    className="b cut"
                    title={holder.person.fullName}
                    onClick={onClose}
                  >
                    {holder.person.fullName}
                  </Link>
                  <span className="sm mu mono cut" title={holder.person.login}>
                    {holder.person.login}
                  </span>
                </div>
                <span className="sm mu">
                  {originLabel(holder.origin)}
                  {" · "}
                  {holder.expiresAt
                    ? t("catalog.holders.until", {
                        date: formatDate(holder.expiresAt, locale, "short"),
                      })
                    : t("common.noExpiry")}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </CatalogSidePanel>
  );
}
