# Visión Facial (OpenCV.js + MediaPipe FaceMesh)

App web que detecta rostro y cuenta **parpadeos**, **alzadas de cejas** y **aperturas de boca** usando **MediaPipe** para landmarks y **OpenCV.js** para un análisis de gradiente (Sobel) en el ROI de cejas.

## Ejecutar
1. Sirve el proyecto con un servidor local (Live Server, http-server, etc.).
2. Abre `index.html` en Chrome/Edge/Opera.
3. Click en **Iniciar** y permite el acceso a la cámara.

> Nota: Las librerías se cargan por CDN. Requiere conexión a internet para los assets wasm/model.

## Ajustes
Edita `assets/config/config.json`:
- `calibration_frames`: frames iniciales para estabilizar el baseline.
- `ear_trigger_ratio`: disparo de parpadeo si `EAR < baseline * ratio`.
- `mar_open_delta`: disparo de boca si `MAR > baseline + delta`.
- `sobel_spike_factor`: disparo de cejas si gradiente ROI > `baseline * factor`.
- `cooldown_frames`: histeresis mínima antes de volver a contar.

## Estructura
```
vision-blink-brow-mouth-app/
├─ index.html
├─ assets/
│  ├─ css/styles.css
│  ├─ js/
│  │  ├─ metrics.js
│  │  ├─ opencv-helpers.js
│  │  ├─ mediapipe-setup.js
│  │  └─ main.js
│  └─ config/config.json
└─ assets/img/ (opcional)
```

## Créditos
- MediaPipe FaceMesh (@mediapipe/face_mesh + camera_utils + drawing_utils).
- OpenCV.js 4.10.0.
- Bootstrap 5.3.
- Programador: **Erick Natanael Samperio Maldonado**.
