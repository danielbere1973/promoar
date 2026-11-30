#!/bin/bash
# Ignored Build Step de Vercel: exit 0 = saltar deploy, exit 1 = desplegar.
BASE="${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}"
CHANGED=$(git diff --name-only "$BASE" HEAD 2>/dev/null) || { echo "No se pudo comparar: se despliega por seguridad."; exit 1; }
[ -z "$CHANGED" ] && { echo "Sin diferencias detectadas: se despliega por seguridad."; exit 1; }
RELEVANT=$( { echo "$CHANGED" | grep -vE "^(lib/scrapers/|scripts/|\.github/)|\.md$|\.test\.ts$"; echo "$CHANGED" | grep -E "^lib/scrapers/(bank-helpers|types|index|modo)\.ts$"; } )
if [ -z "$RELEVANT" ]; then echo "Solo scrapers individuales, scripts o docs: se salta el deploy."; exit 0; fi
echo "Cambios relevantes:"; echo "$RELEVANT"; exit 1
