import { useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";

export interface SpaHrefLinkProps {
  /** An app path with search, as the router sees it: `/catalog?for=3`. */
  href: string;
  className?: string;
  title?: string;
  children: ReactNode;
}

/**
 * A link to an app path built from a string. A plain click navigates in place; a new tab or a
 * copied link follows the href the router's history builds, so the hash-routed demo stays in it.
 */
export function SpaHrefLink({ href, className, title, children }: SpaHrefLinkProps) {
  const router = useRouter();
  return (
    <a
      href={router.history.createHref(href)}
      className={className}
      title={title}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
          return;
        }
        e.preventDefault();
        void router.navigate({ href });
      }}
    >
      {children}
    </a>
  );
}
