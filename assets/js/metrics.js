// Utilidades geométricas y métricas (comentarios concisos)
function dist(a, b){ const dx=a.x-b.x, dy=a.y-b.y; return Math.hypot(dx, dy); }

// EAR (ojos) — sin cambios
function earFromLandmarks(landmarks){
  const L = {h1:33, h2:133, v1a:159, v1b:145, v2a:158, v2b:153};
  const R = {h1:362, h2:263, v1a:386, v1b:374, v2a:385, v2b:380};
  const lH = dist(landmarks[L.h1], landmarks[L.h2]);
  const lV = (dist(landmarks[L.v1a], landmarks[L.v1b]) + dist(landmarks[L.v2a], landmarks[L.v2b]))/2;
  const rH = dist(landmarks[R.h1], landmarks[R.h2]);
  const rV = (dist(landmarks[R.v1a], landmarks[R.v1b]) + dist(landmarks[R.v2a], landmarks[R.v2b]))/2;
  const earL = lV / (lH||1e-6);
  const earR = rV / (rH||1e-6);
  return (earL + earR) / 2;
}

// MAR (boca) — sin cambios
function marFromLandmarks(landmarks){
  const v = dist(landmarks[13], landmarks[14]);
  const h = dist(landmarks[78], landmarks[308]);
  return v / (h||1e-6);
}

/* ---------- CEJAS: “gap” geométrico ojo↔ceja ----------
   Más robusto que Sobel. Calcula la distancia vertical normalizada
   entre el centro del ojo y la ceja correspondiente.
   Izq: ceja [70,63,105,66,107], ojo centro entre (33,133)
   Der: ceja [336,296,334,293,300], ojo centro entre (362,263)
   Normaliza por distancia inter-ocular para hacerlo invariante a escala.
*/
const LEFT_BROW = [70,63,105,66,107];
const RIGHT_BROW = [336,296,334,293,300];

function _avgY(landmarks, idxs){
  let s=0,c=0; for(const i of idxs){ const p=landmarks[i]; if(p){ s+=p.y; c++; } }
  return c? s/c : null;
}

function browEyeGap(landmarks){
  const eyeL = { x:(landmarks[33].x + landmarks[133].x)/2, y:(landmarks[33].y + landmarks[133].y)/2 };
  const eyeR = { x:(landmarks[362].x + landmarks[263].x)/2, y:(landmarks[362].y + landmarks[263].y)/2 };
  const gapNorm = dist(eyeL, eyeR) || 1e-6;

  const browYL = _avgY(landmarks, LEFT_BROW);
  const browYR = _avgY(landmarks, RIGHT_BROW);

  // Ceja más arriba => menor y; usamos ojo.y - ceja.y (positivo cuando sube)
  const gL = (browYL!=null) ? (eyeL.y - browYL)/gapNorm : 0;
  const gR = (browYR!=null) ? (eyeR.y - browYR)/gapNorm : 0;

  return (gL + gR)/2; // gap promedio normalizado (sube ceja => aumenta)
}

window.Metrics = {
  dist, earFromLandmarks, marFromLandmarks, browEyeGap
};
