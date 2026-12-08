#!/usr/bin/env bash
# Sonde du flux GTFS-RT ServiceAlerts (issue #31). Lancée chaque jour par
# .github/workflows/sonde-alertes.yml, et en local : bash scripts/probe-alerts.sh
#
# 204, corps vide ou 0 entité : « aucune alerte », succès.
# Corps non vide : son chemin part dans $GITHUB_OUTPUT, le workflow le joint au run,
# même si le décodage échoue.
# Au moins une entité : commente l'issue une seule fois, en CI seulement.
# Erreur réseau, erreur HTTP ou corps illisible : le script échoue.
set -euo pipefail

FEED_URL="https://api.mrn.cityway.fr/dataflow/info-transport/download?provider=ASTUCE&dataFormat=gtfs-rt"
ISSUE=31
# Repère du commentaire : sa présence sur l'issue empêche tout doublon.
MARKER="<!-- sonde-alertes:premier-echantillon -->"

script_dir="$(cd "$(dirname "$0")" && pwd)"
body_file="${PROBE_BODY_FILE:-$(mktemp -d)/service-alerts.pb}"
summary="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
now="$(date -u +"%Y-%m-%d %H:%M UTC")"

# --retry couvre les délais dépassés et les 408, 429, 500, 502, 503 et 504.
status="$(curl --silent --show-error --fail --location \
  --retry 3 --retry-delay 30 --connect-timeout 10 --max-time 30 \
  --output "$body_file" --write-out "%{http_code}" "$FEED_URL")"
size="$(wc -c <"$body_file" | tr -d " ")"

if [[ "$status" == "204" || "$size" == "0" ]]; then
  echo "Sonde alertes, $now : HTTP $status, corps vide, aucune alerte." >>"$summary"
  exit 0
fi

if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  echo "body_file=$body_file" >>"$GITHUB_OUTPUT"
fi

entities="$(node "$script_dir/count-feed-entities.mjs" "$body_file")"
echo "Sonde alertes, $now : HTTP $status, $size octets, $entities entité(s)." >>"$summary"
if [[ "$entities" == "0" ]]; then
  echo "Aucune alerte." >>"$summary"
  exit 0
fi

if [[ "${GITHUB_ACTIONS:-}" != "true" ]]; then
  echo "Hors CI : pas de commentaire sur #$ISSUE. Corps brut : $body_file" >>"$summary"
  exit 0
fi

repo="$GITHUB_REPOSITORY"
# Pas de pipe vers grep --quiet : avec pipefail, un SIGPIPE de gh ferait croire à
# l'absence du repère, donc à un doublon.
comments="$(gh api --paginate "repos/$repo/issues/$ISSUE/comments" --jq ".[].body")"
if [[ "$comments" == *"$MARKER"* ]]; then
  echo "Échantillon déjà signalé sur #$ISSUE, pas de nouveau commentaire." >>"$summary"
  exit 0
fi

run_url="$GITHUB_SERVER_URL/$repo/actions/runs/$GITHUB_RUN_ID"
gh issue comment "$ISSUE" --repo "$repo" --body "$MARKER
La sonde quotidienne a relevé une première réponse non vide du flux d'alertes trafic.

- Relevé : $now
- Réponse : HTTP $status, $size octets, $entities entité(s)
- Fichier brut : artefact \`service-alerts\` du run $run_url"
echo "Commentaire publié sur #$ISSUE." >>"$summary"
