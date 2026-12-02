import { Button, useToast } from "@dopusk/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { catalogKeys, grantKeys, peopleKeys, retryGrantMutationOptions } from "../../services";
import { useJobPoll } from "../tasks/useJobPoll";

const revokeQueryKeys = [catalogKeys.all, grantKeys.all, peopleKeys.all];

export function RetryRevokeButton({ grantId, failed }: { grantId: number; failed: boolean }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const retry = useMutation(retryGrantMutationOptions());
  const refresh = () => {
    for (const key of revokeQueryKeys) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  };
  const poll = useJobPoll({
    invalidateQueryKeys: revokeQueryKeys,
    onError: refresh,
  });

  if (!failed) return null;

  return (
    <span>
      <Button
        variant="secondary"
        size="sm"
        busy={retry.isPending || poll.isPolling}
        busyLabel={t("status.revoking")}
        onClick={() =>
          retry.mutate(grantId, {
            onSuccess: ({ taskId }) => {
              poll.start(taskId);
              refresh();
            },
            onError: (error) => toast.showConflict(getErrorDisplay(error, locale).description),
          })
        }
      >
        {t("common.retry")}
      </Button>
    </span>
  );
}
