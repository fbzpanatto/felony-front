#!/usr/bin/env bash
set -Eeuo pipefail

frontend=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
backend="$frontend/../felony-backend"
bucket=felonydrift-frontend
distribution=E2S19XLDJ37NHV
identity=arn:aws:iam::454292020022:user/felonydrift-deploy
export AWS_PAGER=''

case "${1:-}" in
  --help)
    printf '%s\n' 'npm run deploy:production [-- --check]' 'Use --check to build both packages locally without publishing.'
    exit 0 ;;
  ''|--check) [[ $# -le 1 ]] || exit 2 ;;
  *) printf '%s\n' 'Use --check ou --help.' >&2; exit 2 ;;
esac

aws_felony() { aws --profile felonydrift "$@"; }

stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
phase='Preparação local'
trap 'printf "Deploy interrompido na etapa %s.\n" "$phase" >&2' ERR
site="$stage/site/browser"

if [[ ${1:-} != --check ]]; then
  phase='Verificação das permissões na AWS'
  if [[ $(aws_felony sts get-caller-identity --query Arn --output text) != "$identity" ]]; then
    printf '%s\n' 'O perfil felonydrift deve usar o usuário felonydrift-deploy.' >&2
    exit 1
  fi
  aws_felony s3api list-objects-v2 --bucket "$bucket" --max-keys 1 > /dev/null
  aws_felony cloudfront get-distribution --id "$distribution" > /dev/null
fi

phase='Build do frontend'
npm --prefix "$frontend" run build -- --configuration production --output-path "$stage/site"
test -s "$site/index.html"

phase='Validação da malha, física e perseguições'
npm --prefix "$frontend" run test:street-release

if [[ ${1:-} == --check ]]; then
  phase='Verificação local do pacote da API'
  FELONY_FRONTEND_DIR="$frontend" npm --prefix "$backend" run deploy:oracle -- --check
  exit 0
fi

phase='Publicação da API na Oracle'
FELONY_FRONTEND_DIR="$frontend" npm --prefix "$backend" run deploy:oracle

phase='Publicação do frontend no S3'
# Asset URLs are not hashed: a full upload keeps no-cache on every object so players revalidate swapped GLBs.
aws_felony s3 cp "$site/" "s3://$bucket/" --recursive --exclude 'index.html' --cache-control 'no-cache' --only-show-errors
aws_felony s3 cp "$site/index.html" "s3://$bucket/index.html" \
  --content-type 'text/html; charset=utf-8' --cache-control 'no-cache' --only-show-errors

phase='Invalidação do CloudFront'
invalidation=$(aws_felony cloudfront create-invalidation --distribution-id "$distribution" \
  --paths '/*' --query 'Invalidation.Id' --output text)
aws_felony cloudfront wait invalidation-completed --distribution-id "$distribution" --id "$invalidation"

phase='Verificação do frontend público'
curl -fsS --max-time 15 https://felonydrift.com.br/ -o "$stage/public-index.html"
cmp -- "$site/index.html" "$stage/public-index.html"
printf '%s\n' 'Deploy do Felony concluído. API, S3 e CloudFront verificados.'
