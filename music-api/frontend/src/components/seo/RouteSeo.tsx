import { useEffect } from "react";
import { useLocation } from "react-router-dom";

import { applyDocumentSeo, resolveRouteSeo } from "../../lib/seo";

/** Declarative head manager that updates SEO metadata whenever the active route changes. */
export function RouteSeo() {
  const { pathname } = useLocation();

  useEffect(() => {
    applyDocumentSeo(resolveRouteSeo(pathname));
  }, [pathname]);

  return null;
}
