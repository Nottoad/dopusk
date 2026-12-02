import { formatDateTime } from "@dopusk/i18n";
import { Button, ConfirmDialog, SidePanel, SkeletonRows, useToast } from "@dopusk/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { getErrorDisplay, parseApiError } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import {
  meKeys,
  mySessionsQueryOptions,
  revokeMySessionMutationOptions,
  revokeOtherSessionsMutationOptions,
} from "../../services/me";
import { BlockErrorState } from "../shell/StateScreens";

function device(userAgent: string | undefined, unknown: string): string {
  if (!userAgent) return unknown;
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Firefox\//.test(userAgent)
      ? "Firefox"
      : /Chrome\//.test(userAgent)
        ? "Chrome"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : unknown;
  const os = /Android/.test(userAgent)
    ? "Android"
    : /iPhone|iPad/.test(userAgent)
      ? "iOS"
      : /Windows/.test(userAgent)
        ? "Windows"
        : /Mac OS/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : unknown;
  return `${browser} · ${os}`;
}

export function MySessionsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, locale } = useI18n();
  const client = useQueryClient();
  const toast = useToast();
  const query = useQuery({ ...mySessionsQueryOptions(), enabled: open });
  const single = useMutation(revokeMySessionMutationOptions());
  const others = useMutation(revokeOtherSessionsMutationOptions());
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string>();
  const sessions = [...(query.data?.items ?? [])].sort(
    (a, b) => Number(b.current) - Number(a.current),
  );
  const count = sessions.filter((session) => !session.current).length;
  const refresh = () => {
    void client.invalidateQueries({ queryKey: meKeys.sessions });
  };
  const fail = (err: unknown) => {
    const display = getErrorDisplay(err, locale);
    setError(display.description);
    if (parseApiError(err).code === "not_found") refresh();
  };

  return (
    <>
      <SidePanel
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        title={t("shell.sessions.title")}
        closeLabel={t("common.close")}
        pad={false}
        footer={
          query.isSuccess ? (
            count > 0 ? (
              <Button
                variant="danger"
                size="md"
                onClick={() => {
                  setError(undefined);
                  setConfirm(true);
                }}
              >
                {t("shell.sessions.endOthers", { count })}
              </Button>
            ) : (
              <span className="sm mu">{t("shell.sessions.noOthers")}</span>
            )
          ) : undefined
        }
      >
        {query.isLoading ? (
          <SkeletonRows rows={3} />
        ) : query.isError ? (
          <BlockErrorState
            description={getErrorDisplay(query.error, locale).description}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <>
            {error && !confirm ? <p role="alert">{error}</p> : null}
            {sessions.map((session) => (
              <div key={session.id} className="li">
                <div className="col" style={{ flex: "1 1 0", minWidth: 0 }}>
                  <span className="b" title={session.userAgent}>
                    {device(session.userAgent, t("shell.sessions.unknownDevice"))}
                  </span>
                  <span className="sm mu">
                    {session.ipAddress ?? t("shell.sessions.unknownIp")}
                  </span>
                  <span className="sm mu">
                    {t("shell.sessions.signedIn", {
                      date: formatDateTime(session.createdAt, locale),
                    })}
                  </span>
                  <span className="sm mu">
                    {t("shell.sessions.expires", {
                      date: formatDateTime(session.expiresAt, locale),
                    })}
                  </span>
                </div>
                {session.current ? (
                  <span className="sm">{t("shell.sessions.current")}</span>
                ) : (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={single.isPending}
                    onClick={() => {
                      setError(undefined);
                      single.mutate(session.id, {
                        onSuccess: () => {
                          refresh();
                          toast.showSuccess(t("shell.sessions.ended"));
                        },
                        onError: fail,
                      });
                    }}
                  >
                    {t("shell.sessions.end")}
                  </Button>
                )}
              </div>
            ))}
          </>
        )}
      </SidePanel>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t("shell.sessions.confirmTitle", { count })}
        description={t("shell.sessions.confirmBody")}
        confirmLabel={t("shell.sessions.endOthers", { count })}
        cancelLabel={t("common.keep")}
        intent="destructive"
        busy={others.isPending}
        busyLabel={t("common.sending")}
        error={error}
        onConfirm={() => {
          setError(undefined);
          others.mutate(undefined, {
            onSuccess: () => {
              setConfirm(false);
              refresh();
            },
            onError: fail,
          });
        }}
      />
    </>
  );
}
