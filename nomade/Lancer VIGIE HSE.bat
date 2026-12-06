@echo off
rem VIGIE HSE sur cle USB : double-cliquer sur ce fichier pour lancer l application (voir LISEZ-MOI.txt).
rem Rien n est installe sur l ordinateur : Node.js est dans le dossier node, les donnees dans le dossier DONNEES.
chcp 65001 >nul
title VIGIE HSE - cle USB
cd /d "%~dp0"
if not exist "node\node.exe" goto sansnode
if not defined VIGIE_DOSSIER set "VIGIE_DOSSIER=%~dp0DONNEES"
if not defined PORT set "PORT=8790"
"node\node.exe" serveur\lancer-poste.js
echo.
echo   VIGIE HSE est arrete. Fermez cette fenetre avant de retirer la cle.
pause
exit /b 0

:sansnode
echo.
echo   Le dossier node de la cle est incomplet : node.exe est introuvable.
echo   Recopiez le dossier VIGIE-HSE depuis le fichier .zip d origine, sans toucher au dossier DONNEES.
echo.
pause
exit /b 1
