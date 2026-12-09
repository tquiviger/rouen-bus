import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { DepartureRow } from "../components/DepartureRow.tsx";
import { LineBadge, type LineBadgeProps } from "../components/LineBadge.tsx";
import { List, ListItem } from "../components/List.tsx";
import { SearchField } from "../components/SearchField.tsx";
import { RowsSkeleton } from "../components/Skeleton.tsx";
import { EmptyState, ErrorState } from "../components/States.tsx";
import { Tabs } from "../components/Tabs.tsx";
import "./global.css";
import styles from "./showcase.module.css";

// Couleurs réelles de routes.txt, dont des paires corrigées (33, F9, T1, 26) et des cas limites.
const lines: LineBadgeProps[] = [
  { shortName: "Métro", color: "123E8B", textColor: "ffffff" },
  { shortName: "T1", color: "E63027", textColor: "ffffff" },
  { shortName: "T4", color: "F5C500", textColor: "1d1d1b" },
  { shortName: "T5", color: "003048", textColor: "ffffff" },
  { shortName: "F1", color: "E6007E", textColor: "ffffff" },
  { shortName: "F3", color: "FFDD00", textColor: "1d1d1b" },
  { shortName: "F9", color: "248BCB", textColor: "FFFFFF" },
  { shortName: "26", color: "0069B4", textColor: "1d1d1b" },
  { shortName: "33", color: "00A983", textColor: "ffffff" },
  { shortName: "Filo'r Z2", color: "FFFFFF", textColor: "1d1d1b" },
  { shortName: "Noctambus", color: "29235C", textColor: "ffde00" },
  { shortName: "530", color: "", textColor: "FFFFFF" },
];

const now = new Date("2026-12-08T13:00:00Z");
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
function line(shortName: string): LineBadgeProps {
  const found = lines.find((l) => l.shortName === shortName);
  if (!found) throw new Error(`Ligne ${shortName} absente de la vitrine`);
  return found;
}

function applyTheme(theme: string) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

function Showcase() {
  const params = new URLSearchParams(location.search);
  const [theme, setTheme] = useState(params.get("theme") ?? "");
  const [query, setQuery] = useState("Théâtre");
  const [view, setView] = useState(params.get("tab") ?? "line");
  useEffect(() => applyTheme(theme), [theme]);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Design system</h1>
        <select value={theme} onChange={(event) => setTheme(event.target.value)}>
          <option value="">Thème du système</option>
          <option value="light">Clair</option>
          <option value="dark">Sombre</option>
        </select>
      </header>

      <SearchField label="Rechercher une ligne ou un arrêt" value={query} onChange={setQuery} />

      <List title="Pastilles">
        <ListItem>
          <div className={styles.badges}>
            {lines.map((props) => (
              <LineBadge key={props.shortName} {...props} />
            ))}
          </div>
        </ListItem>
        <ListItem>
          <div className={styles.badges}>
            {lines.slice(0, 4).map((props) => (
              <LineBadge key={props.shortName} {...props} size="lg" />
            ))}
          </div>
        </ListItem>
      </List>

      <Tabs
        label="Affichage des passages"
        selectedId={view}
        onSelect={setView}
        tabs={[
          {
            id: "line",
            label: "Par ligne",
            panel: (
              <List title="T1 · Mont aux Malades">
                <ListItem>
                  <DepartureRow
                    terminus="CHU Charles Nicolle"
                    scheduledAt={at(3)}
                    realtimeAt={at(3)}
                    now={now}
                  />
                </ListItem>
                <ListItem>
                  <DepartureRow
                    terminus="CHU Charles Nicolle"
                    scheduledAt={at(9)}
                    realtimeAt={at(13)}
                    now={now}
                  />
                </ListItem>
                <ListItem>
                  <DepartureRow terminus="CHU Charles Nicolle" scheduledAt={at(24)} now={now} />
                </ListItem>
              </List>
            ),
          },
          {
            id: "hour",
            label: "Par heure",
            panel: (
              <List title="Prochains passages">
                <ListItem>
                  <DepartureRow
                    line={line("33")}
                    terminus="Hôtel de Ville de Sotteville"
                    scheduledAt={at(0)}
                    realtimeAt={at(0.5)}
                    now={now}
                  />
                </ListItem>
                <ListItem>
                  <DepartureRow
                    line={line("F9")}
                    terminus="Champ de Foire Elbeuf"
                    scheduledAt={at(12)}
                    realtimeAt={at(10)}
                    now={now}
                  />
                </ListItem>
                <ListItem>
                  <DepartureRow
                    line={line("Noctambus")}
                    terminus="Cateliers"
                    scheduledAt={at(95)}
                    now={now}
                  />
                </ListItem>
              </List>
            ),
          },
        ]}
      />

      <List title="États">
        <ListItem>
          <ErrorState failure="network" onRetry={() => {}} announce={false} />
        </ListItem>
        <ListItem>
          <ErrorState failure="server" onRetry={() => {}} announce={false} />
        </ListItem>
        <ListItem>
          <EmptyState>Aucun passage prévu à cet arrêt dans les 7 prochains jours.</EmptyState>
        </ListItem>
        <ListItem>
          <RowsSkeleton rows={3} announce={false} />
        </ListItem>
      </List>
    </main>
  );
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Showcase />
    </StrictMode>,
  );
}
