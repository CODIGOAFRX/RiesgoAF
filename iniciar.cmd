@echo off
setlocal
cd /d "%~dp0"
if not exist "target\riesgoaf-1.0.0.jar" (
  call mvn.cmd package
  if errorlevel 1 (
    echo Se necesita un JDK 21 y Maven para compilar.
    pause
    exit /b 1
  )
)
echo Cuando aparezca "Started RiesgoAF", abre http://127.0.0.1:8791/
java -jar "target\riesgoaf-1.0.0.jar"
if errorlevel 1 pause
