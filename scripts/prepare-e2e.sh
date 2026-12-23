#!/usr/bin/env bash
# Generates the throwaway certificate of the fake GitHub in docker-compose.ci.yaml.
set -euo pipefail

cd "$(dirname "$0")/../.local/fake-github"

openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
    -keyout key.pem -out cert.pem \
    -subj '/CN=github.com' -addext 'subjectAltName=DNS:github.com,DNS:api.github.com'
chmod 644 key.pem
