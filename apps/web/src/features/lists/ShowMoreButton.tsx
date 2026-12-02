import type { TranslationKey, TranslationParams } from "@dopusk/i18n";
import { Button } from "@dopusk/ui";
import { useI18n } from "../../lib/i18n";

export function formatCountWithMore(
  count: number,
  hasMore: boolean,
  t: (key: TranslationKey, params?: TranslationParams) => string,
): string | number {
  return hasMore ? t("common.countPlus", { count }) : count;
}

export interface ShowMoreButtonProps {
  hasMore: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  onLoadMore: () => void;
  label?: string;
}

export function ShowMoreButton({
  hasMore,
  isFetchingNextPage,
  isFetchNextPageError,
  onLoadMore,
  label,
}: ShowMoreButtonProps) {
  const { t } = useI18n();
  if (!hasMore) return null;

  return (
    <Button
      variant="secondary"
      size="sm"
      busy={isFetchingNextPage}
      busyLabel={t("common.loadingMore")}
      onClick={onLoadMore}
    >
      {isFetchNextPageError ? t("common.retry") : (label ?? t("common.showMore"))}
    </Button>
  );
}
