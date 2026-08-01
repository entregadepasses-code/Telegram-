#!/data/data/com.termux/files/usr/bin/bash

RED='\033[1;31m'
GREEN='\033[1;32m'
YELLOW='\033[1;33m'
BLUE='\033[1;34m'
RESET='\033[0m'

if [ ! -f "package.json" ]; then
    echo -e "${RED}[ERROR]${RESET} package.json nao encontrado."
    exit 1
fi

npm install --force --legacy-peer-deps > /dev/null 2>&1

while true
do
    echo ""
    CURRENT_TIME=$(date +"%H:%M:%S")
    CURRENT_DATE=$(date +"%d/%m/%Y")
    echo -e "${BLUE}[START]${RESET} Iniciando em ${CURRENT_DATE} as ${CURRENT_TIME}"

    node bot.js

    EXIT_CODE=$?
    if [ $EXIT_CODE -ne 0 ]; then
        ERROR_LOG=$(node bot.js 2>&1)
        if echo "$ERROR_LOG" | grep -q "Cannot find module"; then
            MODULE=$(echo "$ERROR_LOG" | grep "Cannot find module" | sed -E "s/.*'([^']+)'.*/\1/")
            echo -e "${YELLOW}[WARNING]${RESET} Instalando modulo faltando: ${MODULE}"
            npm install "$MODULE" --save --force --legacy-peer-deps
            echo -e "${GREEN}[SUCCESS]${RESET} ${MODULE} instalado."
        else
            echo -e "${RED}[ERROR]${RESET} Bot caiu."
        fi
    fi

    echo -e "${YELLOW}[WARNING]${RESET} Reiniciando em 5 segundos..."
    sleep 5
done