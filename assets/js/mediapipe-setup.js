// Configuración de MediaPipe FaceMesh (comentarios concisos)
const MP = (function(){
  let faceMesh = null;
  let ready = false;
  let onResultsRef = null;

  function isReady(){ return ready; }

  async function init(onResultsCb){
    // Cierra instancias previas por si existieran
    try { await close(); } catch {}
    onResultsRef = onResultsCb;

    return new Promise((resolve, reject)=>{
      try{
        faceMesh = new FaceMesh({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4/${file}`
        });
        faceMesh.setOptions({
          maxNumFaces: 1,
          refineLandmarks: true,
          minDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5
        });
        faceMesh.onResults(onResultsRef);
        ready = true;
        resolve(faceMesh);
      }catch(err){ reject(err); }
    });
  }

  async function sendFrom(videoEl){
    if(!faceMesh) throw new Error("FaceMesh no inicializado");
    await faceMesh.send({ image: videoEl });
  }

  async function close(){
    if (faceMesh){
      try { await faceMesh.close(); } catch {}
      faceMesh = null;
    }
    ready = false;
    onResultsRef = null;
  }

  return { init, isReady, sendFrom, close };
})();
