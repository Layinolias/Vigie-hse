@echo off
rem VIGIE HSE sur cle USB : revenir a une sauvegarde de vos donnees (voir LISEZ-MOI.txt, section 9).
chcp 65001 >nul
title VIGIE HSE - restauration - cle USB
cd /d "%~dp0"
if not exist "node\node.exe" goto sansnode
if not defined VIGIE_DOSSIER set "VIGIE_DOSSIER=%~dp0DONNEES"
if not defined PORT set "PORT=8790"
"node\node.exe" serveur\restaurer.js
pause
exit /b 0

:sansnode
echo.
echo   Le dossier node de la cle est incomplet : node.exe est introuvable.
echo   Recopiez le dossier VIGIE-HSE depuis le fichier .zip d origine, sans toucher au dossier DONNEES.
echo.
pause
exit /b 1
