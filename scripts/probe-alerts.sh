#!/usr/bin/env bash
# Sonde du flux GTFS-RT ServiceAlerts (issue #31), lancée chaque jour par
# .github/workflows/sonde-alertes.yml.
#
# bash scripts/probe-alerts.sh : relève le flux, utilisable en local.
#   204, corps vide ou 0 entité : « aucune alerte », succès.
#   Corps non vide : body_file part dans $GITHUB_OUTPUT, le workflow le joint au run
#   même si le décodage échoue. Au moins une entité : found=true.
#   Erreur réseau, erreur HTTP ou corps qui n'est pas du GTFS-RT : échec.
# bash scripts/probe-alerts.sh comment <lien de l'artefact> : en CI, après l'envoi
#   de l'artefact, commente l'issue une seule fois.
set -euo pipefail

FEED_URL="https://api.mrn.cityway.fr/dataflow/info-transport/download?provider=ASTUCE&dataFormat=gtfs-rt"
ISSUE=31
# Repère du commentaire : sa présence sur l'issue empêche tout doublon.
MARKER="<!-- sonde-alertes:premier-echantillon -->"
BOT_LOGIN="github-actions[bot]"

summary="${GITHUB_STEP_SUMMARY:-/dev/stdout}"

output() {
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then echo "$1" >>"$GITHUB_OUTPUT"; fi
}

probe() {
  local script_dir body_file now meta status content_type size entities
  script_dir="$(cd "$(dirname "$0")" && pwd)"
  body_file="${PROBE_BODY_FILE:-$(mktemp -d)/service-alerts.pb}"
  now="$(date -u +"%Y-%m-%d %H:%M UTC")"

  # Sur un 204, certaines versions de curl ne créent pas le fichier de sortie.
  : >"$body_file"
  meta="$(curl --silent --show-error --fail --location \
    --retry 3 --retry-all-errors --retry-delay 30 --connect-timeout 10 --max-time 30 \
    --output "$body_file" --write-out "%{http_code} %{content_type}" "$FEED_URL")"
  status="${meta%% *}"
  content_type="${meta#* }"

  if [[ "$status" == "204" || ! -s "$body_file" ]]; then
    echo "Sonde alertes, $now : HTTP $status, corps vide, aucune alerte." >>"$summary"
    return 0
  fi

  size="$(wc -c <"$body_file" | tr -d " ")"
  output "body_file=$body_file"
  echo "Sonde alertes, $now : HTTP $status, $size octets, type « ${content_type:-non annoncé} »." >>"$summary"

  # Le flux n'annonce aucun type : seul un type textuel trahit une page d'erreur.
  if [[ "$content_type" =~ ^(text/|application/(json|xml|xhtml)) ]]; then
    echo "Réponse textuelle, pas un flux GTFS-RT." >>"$summary"
    return 1
  fi

  entities="$(node "$script_dir/count-feed-entities.mjs" "$body_file")"
  echo "$entities entité(s)." >>"$summary"
  if [[ "$entities" == "0" ]]; then
    echo "Aucune alerte." >>"$summary"
    return 0
  fi
  output "found=true"
  output "details=$now, HTTP $status, $size octets, $entities entité(s)"
}

comment() {
  local artifact_url="$1" repo="$GITHUB_REPOSITORY" comments
  # Pas de pipe vers grep --quiet : avec pipefail, un SIGPIPE de gh ferait croire à
  # l'absence du repère, donc à un doublon.
  comments="$(gh api --paginate "repos/$repo/issues/$ISSUE/comments" \
    --jq ".[] | select(.user.login == \"$BOT_LOGIN\") | .body")"
  if grep --quiet --line-regexp --fixed-strings "$MARKER" <<<"$comments"; then
    echo "Échantillon déjà signalé sur #$ISSUE, pas de nouveau commentaire." >>"$summary"
    return 0
  fi

  gh issue comment "$ISSUE" --repo "$repo" --body "$MARKER
La sonde quotidienne a relevé une première réponse non vide du flux d'alertes trafic.

- Relevé : $PROBE_DETAILS
- Fichier brut : $artifact_url
- Run : $GITHUB_SERVER_URL/$repo/actions/runs/$GITHUB_RUN_ID"
  echo "Commentaire publié sur #$ISSUE." >>"$summary"
}

case "${1:-probe}" in
  probe) probe ;;
  comment) comment "$2" ;;
  *)
    echo "usage : $0 [probe | comment <lien de l'artefact>]" >&2
    exit 2
    ;;
esac
