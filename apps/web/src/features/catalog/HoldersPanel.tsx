import type { EntitlementHolder } from "@dopusk/contract";
import { formatUtcDate, selectPlural } from "@dopusk/i18n";
import { EmptyState, SkeletonRows } from "@dopusk/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useCallback } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import {
  catalogDetailQueryOptions,
  entitlementHoldersQueryOptions,
  meQueryOptions,
  useEffectiveSettings,
} from "../../services";
import { PersonLink } from "../links";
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
  const { data: me } = useQuery(meQueryOptions());
  const { data: settings } = useEffectiveSettings();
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
          <div className="col gap-ui-8">
            {holdersQuery.isFetchNextPageError ? (
              <span className="sm err-tx">
                {getErrorDisplay(holdersQuery.error, locale).description}
              </span>
            ) : null}
            <div className="row justify-between gap-ui-12">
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
              <div className="col items-start min-w-0 flex-1">
                <PersonLink
                  person={holder.person}
                  viewer={{ me, settings }}
                  avatarSize={32}
                  showLogin
                  className="b"
                />
                <span className="sm mu ms-10">
                  {originLabel(holder.origin)}
                  {" · "}
                  {holder.expiresAt
                    ? t("catalog.holders.until", {
                        date: formatUtcDate(holder.expiresAt, locale),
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
