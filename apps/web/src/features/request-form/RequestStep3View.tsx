import { formatUnitDays, formatUtcDate } from "@dopusk/i18n";
import {
  Avatar,
  Button,
  EmptyState,
  Panel,
  PanelBody,
  PanelHeader,
  SkeletonRows,
  SystemMark,
  Tag,
  useToast,
} from "@dopusk/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ApiError, getErrorDisplay } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import {
  canRequestForOthers,
  catalogListQueryOptions,
  createRequestMutationOptions,
  effectiveSettingsQueryOptions,
  meQueryOptions,
  settingsKeys,
} from "../../services";
import { resolveCartItemStatus } from "../catalog/CartPanel";
import {
  dateStrToApiIso,
  isItemPerpetual,
  resolveItemExpiryDateStr,
  useRequestDraft,
} from "../catalog/draftStore";
import { accessLevelLabel } from "./accessLevel";
import { RequestStepHeader } from "./RequestStepHeader";

export interface RequestStep3ViewProps {
  onBackToStep2: () => void;
  onCreated: (requestId: number) => void;
}

export function RequestStep3View({ onBackToStep2, onCreated }: RequestStep3ViewProps) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const meQuery = useQuery(meQueryOptions());
  const settingsQuery = useQuery(effectiveSettingsQueryOptions());
  const me = meQuery.data;
  const effectiveSettings = settingsQuery.data;
  const requestForOthers = canRequestForOthers(effectiveSettings, me);

  const { draft, updateDraft, clearDraft } = useRequestDraft(me?.person.id);

  const activeRecipientId =
    requestForOthers && draft.recipientMode === "other" && draft.recipient
      ? draft.recipient.id
      : undefined;

  const catalogQuery = useQuery({
    ...catalogListQueryOptions({ for: activeRecipientId }),
    enabled: Boolean(me),
  });

  const createMutation = useMutation(createRequestMutationOptions());

  const [submitSummaryError, setSubmitSummaryError] = useState<string | null>(null);
  const [itemErrorsById, setItemErrorsById] = useState<Record<number, string>>({});

  const catalogItemsById = useMemo(() => {
    const map = new Map<number, NonNullable<typeof catalogQuery.data>["items"][number]>();
    for (const item of catalogQuery.data?.items ?? []) {
      map.set(item.id, item);
    }
    return map;
  }, [catalogQuery.data?.items]);

  const sendableItems = useMemo(
    () =>
      draft.items.filter(
        (item) =>
          resolveCartItemStatus(item, catalogItemsById, catalogQuery.isSuccess).kind === "ok",
      ),
    [draft.items, catalogItemsById, catalogQuery.isSuccess],
  );

  const recipientPerson =
    requestForOthers && draft.recipientMode === "other" && draft.recipient
      ? draft.recipient
      : me?.person;

  const levelFor = (item: (typeof sendableItems)[number]) =>
    item.level ?? catalogItemsById.get(item.entitlementId)?.defaultLevel;

  const handleSend = () => {
    setSubmitSummaryError(null);
    setItemErrorsById({});

    const payloadItems = sendableItems.map((item) => {
      const level = levelFor(item);
      if (isItemPerpetual(item.term) || item.durationMode === "perpetual") {
        return { entitlementId: item.entitlementId, level, perpetual: true };
      }
      const dateStr = resolveItemExpiryDateStr(item);
      return {
        entitlementId: item.entitlementId,
        level,
        perpetual: false,
        requestedUntil: dateStr ? dateStrToApiIso(dateStr) : undefined,
      };
    });

    const trimmedJust = draft.justification.trim();
    createMutation.mutate(
      {
        beneficiaryId: activeRecipientId,
        justification: trimmedJust.length > 0 ? trimmedJust : undefined,
        items: payloadItems,
      },
      {
        onSuccess: (created) => {
          clearDraft();
          toast.showSuccess(t("requestForm.toastSent", { id: created.id }), {
            label: t("common.open"),
            onClick: () => onCreated(created.id),
          });
          onCreated(created.id);
        },
        onError: (err) => {
          if (err instanceof ApiError) {
            const display = getErrorDisplay(err, locale);
            const nextItemErrors: Record<number, string> = {};
            for (const [path, message] of Object.entries(display.fieldErrors)) {
              const match = /^items\.(\d+)(?:\.|$)/.exec(path);
              if (match?.[1] !== undefined) {
                const targetItem = sendableItems[Number(match[1])];
                if (targetItem) {
                  nextItemErrors[targetItem.entitlementId] = message;
                }
              }
            }
            if (Object.keys(nextItemErrors).length > 0) {
              setItemErrorsById(nextItemErrors);
              setSubmitSummaryError(t("requestForm.submitItemErrorsNote"));
              return;
            }
            if (err.is("forbidden")) {
              if (draft.recipientMode === "other" || draft.recipient !== null) {
                updateDraft((prev) => ({
                  ...prev,
                  recipientMode: "me",
                  recipient: null,
                }));
                void queryClient.invalidateQueries({ queryKey: settingsKeys.effective });
                setSubmitSummaryError(t("cart.recipientResetNotice"));
                return;
              }
              setSubmitSummaryError(display.description);
              return;
            }
            if (err.is("validation") || err.is("conflict")) {
              setSubmitSummaryError(display.description);
              return;
            }
          }
          setSubmitSummaryError(t("requestForm.submitErrorNetwork"));
        },
      },
    );
  };

  if (!me || catalogQuery.isLoading) {
    return (
      <div className="stack">
        <RequestStepHeader step={3} />
        <Panel>
          <SkeletonRows rows={4} />
        </Panel>
      </div>
    );
  }

  if (sendableItems.length === 0) {
    return (
      <div className="stack">
        <RequestStepHeader step={3} />
        <Panel>
          <EmptyState
            art="empty"
            title={t("cart.emptyTitle")}
            description={t("cart.emptyBody")}
            action={
              <Link to="/catalog" className="btn p">
                {t("kit.state.emptyAction")}
              </Link>
            }
          />
        </Panel>
      </div>
    );
  }

  return (
    <div className="form-stack">
      <RequestStepHeader step={3} />

      <div className="fcols">
        <div className="stack">
          {submitSummaryError ? (
            <div className="ban err" role="alert">
              <div className="col" style={{ gap: 4 }}>
                <span className="b">{t("requestForm.submitErrorTitle")}</span>
                <span>{submitSummaryError}</span>
              </div>
            </div>
          ) : null}

          <Panel>
            <PanelHeader title={t("requestForm.summaryTitle")} />
            <PanelBody>
              <div className="li justify-between" style={{ paddingTop: 12, paddingBottom: 12 }}>
                <div className="col" style={{ gap: 4 }}>
                  <span className="sm mu">{t("requestForm.requestedBy")}</span>
                  <div className="row" style={{ gap: 8 }}>
                    <Avatar seed={me.person.login} size={24} />
                    <span className="b">{me.person.fullName}</span>
                    <span className="sm mu mono">{me.person.login}</span>
                  </div>
                </div>
              </div>

              <div className="li justify-between" style={{ paddingTop: 12, paddingBottom: 12 }}>
                <div className="col" style={{ gap: 4 }}>
                  <span className="sm mu">{t("requestForm.recipient")}</span>
                  {recipientPerson ? (
                    <div className="row" style={{ gap: 8 }}>
                      <Avatar
                        seed={recipientPerson.login}
                        kind={recipientPerson.kind === "guest" ? "external" : "person"}
                        size={24}
                      />
                      <span className="b">{recipientPerson.fullName}</span>
                      <span className="sm mu mono">{recipientPerson.login}</span>
                    </div>
                  ) : null}
                </div>
                <Link to="/catalog" search={{ panel: "cart" }} className="btn t">
                  {t("cart.changeRecipient")}
                </Link>
              </div>

              <div
                className="li items-start justify-between"
                style={{ paddingTop: 12, paddingBottom: 12 }}
              >
                <div className="col min-w-0 flex-1" style={{ gap: 12 }}>
                  <span className="sm mu">{t("requestForm.items")}</span>
                  <div className="col" style={{ gap: 12 }}>
                    {sendableItems.map((item) => {
                      const perpetual = isItemPerpetual(item.term);
                      const level = levelFor(item);
                      const expiryStr = resolveItemExpiryDateStr(item);
                      const itemError = itemErrorsById[item.entitlementId];
                      const durationText = perpetual
                        ? t("common.noExpiry")
                        : expiryStr
                          ? item.durationMode === "days" && item.durationDays
                            ? `${t("requestForm.untilDateValue", {
                                date: formatUtcDate(expiryStr, locale, "long"),
                              })} (${formatUnitDays(item.durationDays, locale)})`
                            : t("requestForm.untilDateValue", {
                                date: formatUtcDate(expiryStr, locale, "long"),
                              })
                          : t("common.noExpiry");

                      return (
                        <div
                          key={item.entitlementId}
                          className={itemError ? "item-err-box" : "sunk"}
                          style={{ padding: 12 }}
                        >
                          <div className="row items-start justify-between" style={{ gap: 8 }}>
                            <div className="row min-w-0 flex-1 items-start" style={{ gap: 8 }}>
                              <SystemMark
                                name={item.system.name}
                                code={item.system.code}
                                mark={item.system.mark}
                                iconAt={item.system.iconAt}
                                size={24}
                              />
                              <div className="col min-w-0 flex-1" style={{ gap: 4 }}>
                                <div className="row flex-wrap" style={{ gap: 8 }}>
                                  <span className="b cut" title={item.name}>
                                    {item.name}
                                  </span>
                                  {item.approvalClass === "privileged" ? (
                                    <Tag>{t("common.privileged")}</Tag>
                                  ) : null}
                                </div>
                                <span className="sm mu">
                                  {durationText} · {t("requestForm.approverLabel")}:{" "}
                                  {item.owners.length > 0
                                    ? item.owners.map((o) => o.fullName).join(", ")
                                    : t("catalog.ownersAdmins")}
                                </span>
                                {level ? (
                                  <span className="sm mu">
                                    {t("common.accessLevelValue", {
                                      level: accessLevelLabel(level, t),
                                    })}
                                  </span>
                                ) : null}
                                {itemError ? (
                                  <span className="hint err-tx">{itemError}</span>
                                ) : null}
                              </div>
                            </div>
                            {itemError ? (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  updateDraft((prev) => ({
                                    ...prev,
                                    items: prev.items.filter(
                                      (entry) => entry.entitlementId !== item.entitlementId,
                                    ),
                                  }));
                                  setItemErrorsById((prev) => {
                                    const next = { ...prev };
                                    delete next[item.entitlementId];
                                    return next;
                                  });
                                }}
                              >
                                {t("requestForm.removeItem")}
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <Link to="/requests/new" replace className="btn t">
                  {t("cart.changeRecipient")}
                </Link>
              </div>

              <div
                className="li items-start justify-between"
                style={{ paddingTop: 12, paddingBottom: 12 }}
              >
                <div className="col min-w-0 flex-1" style={{ gap: 4 }}>
                  <span className="sm mu">{t("requestForm.justificationTitle")}</span>
                  <span className={draft.justification.trim() ? "" : "mu"}>
                    {draft.justification.trim() || t("requestForm.justificationNotProvided")}
                  </span>
                </div>
                <Link to="/requests/new" replace className="btn t">
                  {t("cart.changeRecipient")}
                </Link>
              </div>
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader title={t("requestForm.whatHappensNext")} />
            <PanelBody pad>
              <ul className="col" style={{ gap: 8, paddingLeft: 16 }}>
                <li>{t("requestForm.nextNotify")}</li>
                <li>
                  {effectiveSettings?.requestVisibility === "all"
                    ? t("requestForm.nextVisibilityAll")
                    : t("requestForm.nextVisibilityParticipants")}
                </li>
                <li>{t("requestForm.nextSeparate")}</li>
              </ul>
            </PanelBody>
          </Panel>

          <Panel>
            <div className="panel-b btns">
              <Button
                variant="primary"
                size="md"
                busy={createMutation.isPending}
                busyLabel={t("common.sending")}
                onClick={handleSend}
              >
                {t("requestForm.sendRequest")}
              </Button>
              <Button
                variant="tertiary"
                size="md"
                disabled={createMutation.isPending}
                onClick={onBackToStep2}
              >
                {t("common.back")}
              </Button>
            </div>
          </Panel>
        </div>

        <aside className="stack">
          <Panel>
            <PanelHeader title={t("requestForm.sidebarTitle")} />
            <PanelBody pad>
              <p className="mu">{t("requestForm.sidebarBody")}</p>
            </PanelBody>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
