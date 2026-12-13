#!/bin/bash
set -euo pipefail
TOKEN=$(curl -fsS -H Metadata:true 'http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https%3A%2F%2Fmanagement.azure.com%2F' | jq -r .access_token)
RESOURCE_ID=$(curl -fsS -H Metadata:true 'http://169.254.169.254/metadata/instance/compute/resourceId?api-version=2021-02-01&format=text')
curl -fsS -X POST -H "Authorization: Bearer $TOKEN" \
  "https://management.azure.com${RESOURCE_ID}/deallocate?api-version=2024-07-01"
