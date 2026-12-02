import type { PersonDirectoryItem } from "@dopusk/contract";
import { Avatar, SearchIcon, SkeletonRows } from "@dopusk/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { peopleListQueryOptions } from "../../services";

export interface PersonSearchProps {
  label: string;
  placeholder: string;
  excludeIds: ReadonlySet<number>;
  onSelect: (person: PersonDirectoryItem) => void;
}

export function PersonSearch({ label, placeholder, excludeIds, onSelect }: PersonSearchProps) {
  const { t } = useI18n();
  const inputId = useId();
  const [queryText, setQueryText] = useState("");
  const [debounced, setDebounced] = useState("");
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(queryText.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [queryText]);

  const peopleQuery = useQuery({
    ...peopleListQueryOptions({ q: debounced, status: "active", limit: 8 }),
    enabled: debounced.length >= 2,
  });
  const suggestions = useMemo(
    () => (peopleQuery.data?.items ?? []).filter((person) => !excludeIds.has(person.id)),
    [peopleQuery.data?.items, excludeIds],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [suggestions.length]);

  const showPopover = focused && queryText.trim().length >= 2;

  const select = (person: PersonDirectoryItem) => {
    onSelect(person);
    setQueryText("");
    setDebounced("");
    setFocused(false);
  };

  return (
    <div style={{ position: "relative", width: "100%" }}>
      <div className="fld c">
        <SearchIcon />
        <input
          id={inputId}
          type="search"
          value={queryText}
          aria-label={label}
          placeholder={placeholder}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            window.setTimeout(() => setFocused(false), 150);
          }}
          onChange={(e) => setQueryText(e.target.value)}
          onKeyDown={(e) => {
            if (!showPopover || suggestions.length === 0) {
              if (e.key === "Escape") setFocused(false);
              return;
            }
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % suggestions.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              const target = suggestions[activeIndex];
              if (target) select(target);
            } else if (e.key === "Escape") {
              e.preventDefault();
              setFocused(false);
            }
          }}
        />
      </div>
      {showPopover ? (
        <div className="tb-search-pop" role="listbox" aria-label={label}>
          {peopleQuery.isLoading ? (
            <SkeletonRows rows={2} />
          ) : suggestions.length === 0 ? (
            <p className="sm mu" style={{ padding: 8 }}>
              {t("shell.searchNoResults")}
            </p>
          ) : (
            suggestions.map((person, idx) => (
              <button
                key={person.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                data-highlighted={idx === activeIndex ? "" : undefined}
                className="menu-item"
                style={{ border: 0, width: "100%", justifyContent: "space-between" }}
                onMouseDown={(e) => {
                  e.preventDefault();
                  select(person);
                }}
              >
                <span className="row" style={{ gap: 8, minWidth: 0 }}>
                  <Avatar seed={person.login} size={24} />
                  <span className="cut" title={person.fullName}>
                    {person.fullName}
                  </span>
                </span>
                <span className="sm mu mono">{person.login}</span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
