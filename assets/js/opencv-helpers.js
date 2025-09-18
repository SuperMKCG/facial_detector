// Funciones con OpenCV.js (comentarios concisos)
// Nota: espera a que OpenCV esté listo (Module['onRuntimeInitialized'])
const CVH = (function(){
  let ready = false;
  let lastAvg = null; // baseline para ROI cejas
  let frameCount = 0;

  function isReady(){ return ready && typeof cv !== 'undefined' && cv?.Mat; }
  function setReady(){ ready = true; }

  // Asegura una fuente tipo <canvas> 2D para imread.
  // Si llega <video> / OffscreenCanvas / imagen sin contexto 2D, copia a un canvas temporal.
  function ensureCanvas2D(source, w, h){
    if (source instanceof HTMLCanvasElement){
      const ctx = source.getContext('2d');
      if (ctx) return source;
    }
    // Crear canvas temporal y pintar la fuente
    const tmp = document.createElement('canvas');
    tmp.width = w; tmp.height = h;
    const tctx = tmp.getContext('2d');
    try { tctx.drawImage(source, 0, 0, w, h); } catch(e){ /* noop */ }
    return tmp;
  }

  // Calcula intensidad de gradiente (Sobel) promedio en ROI de cejas
  // frameSource: canvas (preferido) o imagen/video; roi: normalizado; dev: {w,h}
  function sobelMeanInROI(frameSource, roi, dev){
    const safeCanvas = ensureCanvas2D(frameSource, dev.w, dev.h);

    // Mat desde canvas seguro
    const src = cv.imread(safeCanvas);
    const gray = new cv.Mat();
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

    // ROI normalizado -> pixeles con límites
    const x = Math.max(0, Math.round((roi.cx - roi.widthN/2) * dev.w));
    const y = Math.max(0, Math.round((roi.cy - roi.heightN/2) * dev.h));
    const w = Math.min(dev.w - x, Math.round(roi.widthN * dev.w));
    const h = Math.min(dev.h - y, Math.round(roi.heightN * dev.h));

    if (w <= 4 || h <= 4){
      src.delete(); gray.delete();
      return { mean: 0, rect: {x:0,y:0,w:0,h:0} };
    }

    const roiMat = gray.roi(new cv.Rect(x, y, w, h));
    const gradX = new cv.Mat(), gradY = new cv.Mat(), absX = new cv.Mat(), absY = new cv.Mat(), mag = new cv.Mat();
    cv.Sobel(roiMat, gradX, cv.CV_16S, 1, 0, 3, 1, 0, cv.BORDER_DEFAULT);
    cv.Sobel(roiMat, gradY, cv.CV_16S, 0, 1, 3, 1, 0, cv.BORDER_DEFAULT);
    cv.convertScaleAbs(gradX, absX);
    cv.convertScaleAbs(gradY, absY);
    cv.addWeighted(absX, 0.5, absY, 0.5, 0, mag);
    const mean = cv.mean(mag)[0];

    // Liberar
    src.delete(); gray.delete(); roiMat.delete();
    gradX.delete(); gradY.delete(); absX.delete(); absY.delete(); mag.delete();

    return { mean, rect: {x,y,w,h} };
  }

  function updateBaseline(current, calibFrames){
    frameCount++;
    if (lastAvg === null) lastAvg = current;
    const alpha = (frameCount < calibFrames) ? 0.15 : 0.03; // estable
    lastAvg = (1 - alpha) * (lastAvg ?? current) + alpha * current;
    return { baseline: lastAvg, calibrated: frameCount >= calibFrames };
  }

  return { isReady, setReady, sobelMeanInROI, updateBaseline };
})();

// Señal de que OpenCV está listo
if (typeof Module !== 'undefined'){
  Module['onRuntimeInitialized'] = () => { CVH.setReady(); };
}
