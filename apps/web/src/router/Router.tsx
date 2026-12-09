import {
  type AnchorHTMLAttributes,
  createContext,
  type MouseEvent,
  type ReactNode,
  use,
  useSyncExternalStore,
} from "react";
import type { Arrival, Navigator } from "./navigator.ts";
import { type LinkableRoute, type Route, routePath } from "./routes.ts";

const NavigatorContext = createContext<Navigator | null>(null);

export function RouterProvider({
  navigator,
  children,
}: {
  navigator: Navigator;
  children: ReactNode;
}) {
  return <NavigatorContext value={navigator}>{children}</NavigatorContext>;
}

function useNavigator(): Navigator {
  const navigator = use(NavigatorContext);
  if (!navigator) throw new Error("useNavigator doit être appelé sous <RouterProvider>");
  return navigator;
}

export function useRoute(): Route {
  const navigator = useNavigator();
  return useSyncExternalStore(navigator.subscribe, navigator.getRoute, navigator.getRoute);
}

/** Comment l'écran courant a été atteint. Relu à chaque rendu, donc à chaque changement d'écran. */
export function useArrival(): Arrival {
  return useNavigator().getArrival();
}

/** Vrai pour un clic que le routeur doit intercepter : les autres ouvrent un onglet, téléchargent... */
export function isRouterClick(
  event: Pick<
    MouseEvent,
    "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "defaultPrevented"
  >,
  link: { target?: string | undefined; download?: unknown },
): boolean {
  return (
    (link.target === undefined || link.target === "_self") &&
    link.download === undefined &&
    event.button === 0 &&
    !event.defaultPrevented &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

export type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  to: LinkableRoute;
};

/** Lien interne : vraie balise <a>, navigation sans rechargement sur un clic simple. */
export function Link({ to, onClick, children, ...rest }: LinkProps) {
  const navigator = useNavigator();
  const current = useRoute();
  const href = routePath(to);
  const isCurrent = current.name !== "notFound" && routePath(current) === href;

  return (
    <a
      {...rest}
      href={href}
      aria-current={isCurrent ? "page" : undefined}
      onClick={(event) => {
        onClick?.(event);
        if (!isRouterClick(event, rest)) return;
        event.preventDefault();
        navigator.navigate(to);
      }}
    >
      {children}
    </a>
  );
}
