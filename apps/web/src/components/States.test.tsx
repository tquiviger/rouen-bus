import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Bone, Skeleton } from "./Skeleton.tsx";
import { EmptyState, ErrorState, retryFrom } from "./States.tsx";

const text = (html: string) => html.replace(/<[^>]+>/g, "");

describe("ErrorState", () => {
  it("parle de connexion quand la requête n'aboutit pas", () => {
    const html = renderToStaticMarkup(<ErrorState failure="network" onRetry={() => {}} />);
    expect(text(html)).toContain("Connexion indisponible.");
    expect(html).toContain('role="alert"');
    expect(html).toMatch(/<button type="button"[^>]*>Réessayer<\/button>/);
  });

  it("complète le message d'une piste propre à l'écran, annoncée avec lui", () => {
    const html = renderToStaticMarkup(
      <ErrorState failure="network" hint="Ajoutez cet arrêt." onRetry={() => {}} />,
    );
    expect(html).toMatch(
      /role="alert".*Connexion indisponible\..*<p[^>]*>Ajoutez cet arrêt\.<\/p>/,
    );
  });

  it("parle du service quand la réponse est inexploitable", () => {
    const html = renderToStaticMarkup(<ErrorState failure="server" onRetry={() => {}} />);
    expect(text(html)).toContain("Le service ne répond pas.");
    expect(text(html)).not.toContain("Connexion");
  });

  it("peut se taire auprès des lecteurs d'écran, dans une carte parmi d'autres", () => {
    const html = renderToStaticMarkup(
      <ErrorState failure="server" onRetry={() => {}} announce={false} retryLabel="Théâtre" />,
    );
    expect(html).not.toContain('role="alert"');
    expect(html).toMatch(/Réessayer<span class="visually-hidden"> Théâtre<\/span>/);
  });
});

describe("relance depuis le bouton Réessayer", () => {
  it("place le focus sur le contenu de l'écran avant que le bouton ne disparaisse", () => {
    const calls: string[] = [];
    const main = { focus: () => calls.push("focus main") };
    const button = { closest: (selector: string) => (selector === "main" ? main : null) };

    retryFrom(button as unknown as HTMLElement, () => calls.push("retry"));

    expect(calls).toEqual(["focus main", "retry"]);
  });
});

describe("EmptyState", () => {
  it("affiche son message et son action", () => {
    const html = renderToStaticMarkup(
      <EmptyState action={<a href="/recherche">Rechercher</a>}>Aucun favori.</EmptyState>,
    );
    expect(html).toMatch(/<p[^>]*>Aucun favori\.<\/p>/);
    expect(html).toContain('<a href="/recherche">Rechercher</a>');
  });
});

describe("Skeleton", () => {
  it("annonce le chargement et cache ses formes aux lecteurs d'écran", () => {
    const html = renderToStaticMarkup(
      <Skeleton>
        <Bone width="60%" />
      </Skeleton>,
    );
    // Le texte annoncé reste hors de la partie révélée avec retard : il est lu tout de suite.
    expect(html).toMatch(/^<div role="status"><span class="visually-hidden">Chargement…<\/span>/);
    expect(html).toMatch(/<div aria-hidden="true" class="[^"]+"><span[^>]*style="width:60%"/);
  });
});
