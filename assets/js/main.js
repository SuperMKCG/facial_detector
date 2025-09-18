// Lógica principal: UI, cámara y pipeline (comentarios concisos y claros)
(() => {
  const UI = {
    video: document.getElementById('video'),
    overlay: document.getElementById('overlay'),
    btnStart: document.getElementById('btnStart'),
    btnStop: document.getElementById('btnStop'),
    btnReset: document.getElementById('btnReset'),
    status: document.getElementById('statusText'),
    fps: document.getElementById('fps'),
    calibState: document.getElementById('calibState'),
    toggleOverlay: document.getElementById('toggleOverlay'),
    countBlink: document.getElementById('countBlink'),
    countBrow: document.getElementById('countBrow'),
    countMouth: document.getElementById('countMouth'),
    cfgCalibFrames: document.getElementById('cfgCalibFrames'),
    cfgEarRatio: document.getElementById('cfgEarRatio'),
    cfgMarDelta: document.getElementById('cfgMarDelta'),
    cfgSobelFactor: document.getElementById('cfgSobelFactor'),
    cfgCooldown: document.getElementById('cfgCooldown')
  };

  const State = {
    running: false,
    starting: false, // evita dobles inicios
    blinkCount: 0,
    browCount: 0,
    mouthCount: 0,

    // Parpadeo (flanco con histéresis)
    isEyesClosed: false,
    eyeBelowFrames: 0,
    eyeAboveFrames: 0,

    // Baselines
    baselineEAR: null,
    baselineMAR: null,

    // Cejas
    baselineBrowGap: null,
    browGapEMA: null,
    isBrowRaised: false,

    // Boca
    isMouthOpen: false,
    mouthAboveFrames: 0,
    mouthBelowFrames: 0,

    // Sliders runtime
    browKUp: 1.18,
    browKDown: 1.08,

    lastTick: performance.now(),
    frames: 0,

    config: null,
    camera: null,
    canvasCtx: null,
    size: { w: 640, h: 480 },

    sobelCalibrated: true // cejas por geometría; mostramos OK
  };

  // === Utilidades cámara ===
  function hardStopVideoStream(){
    try{
      const ms = UI.video.srcObject;
      if (ms && ms.getTracks){
        ms.getTracks().forEach(t => { try{ t.stop(); }catch{} });
      }
    }catch{}
    UI.video.srcObject = null;
    try{ UI.video.pause(); }catch{}
  }

  // === Config base (no se modifica a disco) ===
  async function loadConfig(){
    const res = await fetch('assets/config/config.json', {cache:'no-store'});
    if(!res.ok) throw new Error('No se pudo cargar config.json');
    State.config = await res.json();
    UI.cfgCalibFrames.textContent = State.config.calibration_frames;
    UI.cfgEarRatio.textContent    = State.config.ear_trigger_ratio;
    UI.cfgMarDelta.textContent    = State.config.mar_open_delta;
    UI.cfgSobelFactor.textContent = State.config.sobel_spike_factor;
    UI.cfgCooldown.textContent    = State.config.cooldown_frames;
  }

  // === Canvas ===
  function setupCanvasSize(){
    UI.video.width = State.size.w; UI.video.height = State.size.h;
    UI.overlay.width = State.size.w; UI.overlay.height = State.size.h;
    State.canvasCtx = UI.overlay.getContext('2d', { willReadFrequently: true });
    // limpiar
    State.canvasCtx.clearRect(0,0,UI.overlay.width, UI.overlay.height);
  }

  // === Cámara con camera_utils (recrear SIEMPRE) ===
  async function startCamera(){
    return new Promise((resolve) => {
      const cam = new Camera(UI.video, {
        onFrame: async () => { if (State.running) await MP.sendFrom(UI.video); },
        width: State.size.w, height: State.size.h
      });
      State.camera = cam;
      cam.start();
      resolve();
    });
  }

  // === Pipeline principal ===
  function onResults(results){
    const ctx = State.canvasCtx;
    const w = UI.overlay.width, h = UI.overlay.height;

    ctx.save();
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(results.image, 0, 0, w, h);

    const hasFace = results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0;
    if (hasFace){
      const lm = results.multiFaceLandmarks[0];

      // Métricas
      const ear = Metrics.earFromLandmarks(lm);
      const mar = Metrics.marFromLandmarks(lm);
      const browGap = Metrics.browEyeGap(lm);

      // Baselines
      const beta = 0.02;
      if (State.baselineEAR === null) State.baselineEAR = ear;
      if (State.baselineMAR === null) State.baselineMAR = mar;
      if (State.baselineBrowGap === null) State.baselineBrowGap = browGap;
      State.baselineEAR     = (1-beta)*State.baselineEAR     + beta*ear;
      State.baselineMAR     = (1-beta)*State.baselineMAR     + beta*mar;
      State.baselineBrowGap = (1-beta)*State.baselineBrowGap + beta*browGap;

      // EMA cejas
      const alphaBrow = 0.35;
      State.browGapEMA = (State.browGapEMA == null) ? browGap : (1-alphaBrow)*State.browGapEMA + alphaBrow*browGap;

      // --- Parpadeo: flanco + histéresis ---
      const closeThresh = State.baselineEAR * State.config.ear_trigger_ratio;
      const openThresh  = State.baselineEAR * (State.config.ear_trigger_ratio + 0.08);
      const needCloseFrames = 2, needOpenFrames = 2;

      if (ear < closeThresh){ State.eyeBelowFrames++; State.eyeAboveFrames = 0; }
      else if (ear > openThresh){ State.eyeAboveFrames++; State.eyeBelowFrames = 0; }
      else { State.eyeBelowFrames = 0; State.eyeAboveFrames = 0; }

      if (!State.isEyesClosed && State.eyeBelowFrames >= needCloseFrames){
        State.blinkCount++; State.isEyesClosed = true; State.eyeBelowFrames = 0;
      }
      if (State.isEyesClosed && State.eyeAboveFrames >= needOpenFrames){
        State.isEyesClosed = false; State.eyeAboveFrames = 0;
      }

      // --- Boca: flanco + frames (ya estable) ---
      const upThresh   = State.baselineMAR + State.config.mar_open_delta;
      const downThresh = State.baselineMAR + State.config.mar_open_delta*0.6;
      const needUpFrames = 2, needDownFrames = 2;

      if (mar > upThresh){ State.mouthAboveFrames++; State.mouthBelowFrames = 0; }
      else if (mar < downThresh){ State.mouthBelowFrames++; State.mouthAboveFrames = 0; }
      else { State.mouthAboveFrames = 0; State.mouthBelowFrames = 0; }

      if (!State.isMouthOpen && State.mouthAboveFrames >= needUpFrames){
        State.mouthCount++; State.isMouthOpen = true; State.mouthAboveFrames = 0;
      }
      if (State.isMouthOpen && State.mouthBelowFrames >= needDownFrames){
        State.isMouthOpen = false; State.mouthBelowFrames = 0;
      }

      // --- Cejas: flanco + histéresis con sliders ---
      const browUp   = State.baselineBrowGap * State.browKUp;
      const browDown = State.baselineBrowGap * State.browKDown;
      const browRaisedNow =
        (State.browGapEMA > browUp)   ? true  :
        (State.browGapEMA < browDown) ? false :
        State.isBrowRaised;

      if (browRaisedNow && !State.isBrowRaised){ State.browCount++; }
      State.isBrowRaised = browRaisedNow;

      // Dibujo
      if (UI.toggleOverlay.checked){
        drawConnectors(ctx, lm, FACEMESH_TESSELATION, {color:'#6b7280', lineWidth:0.3});
        drawConnectors(ctx, lm, FACEMESH_RIGHT_EYE,   {color:'#22c55e', lineWidth:1.5});
        drawConnectors(ctx, lm, FACEMESH_LEFT_EYE,    {color:'#22c55e', lineWidth:1.5});
        drawConnectors(ctx, lm, FACEMESH_LIPS,        {color:'#60a5fa', lineWidth:1.5});
        if (typeof FACEMESH_LEFT_EYEBROW !== 'undefined')  drawConnectors(ctx, lm, FACEMESH_LEFT_EYEBROW,  {color:'#f59e0b', lineWidth:1.8});
        if (typeof FACEMESH_RIGHT_EYEBROW !== 'undefined') drawConnectors(ctx, lm, FACEMESH_RIGHT_EYEBROW, {color:'#f59e0b', lineWidth:1.8});

        ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(8,8,320,74);
        ctx.fillStyle = '#fff'; ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(`EAR=${ear.toFixed(3)} base=${State.baselineEAR.toFixed(3)}`, 14, 24);
        ctx.fillText(`MAR=${mar.toFixed(3)} base=${State.baselineMAR.toFixed(3)}`, 14, 40);
        ctx.fillText(`BrowGap=${State.browGapEMA?.toFixed(3)??'0'} base=${State.baselineBrowGap.toFixed(3)}`, 14, 56);
      }

      // UI contadores
      UI.countBlink.textContent = State.blinkCount;
      UI.countMouth.textContent = State.mouthCount;
      UI.countBrow.textContent  = State.browCount;
    }

    ctx.restore();

    // FPS
    State.frames++;
    const now = performance.now();
    if (now - State.lastTick > 500){
      const dt = (now - State.lastTick)/1000;
      UI.fps.textContent = (State.frames/dt)|0;
      State.frames = 0; State.lastTick = now;
    }
    UI.calibState.textContent = 'OK';
  }

  // === Sliders (runtime, no persisten) ===
  function setupDynamicSliders(){
    const slEAR = document.getElementById('slEAR');
    const slMAR = document.getElementById('slMAR');
    const slBrowUp = document.getElementById('slBrowUp');
    const slBrowDown = document.getElementById('slBrowDown');

    const valEAR = document.getElementById('valEAR');
    const valMAR = document.getElementById('valMAR');
    const valBrowUp = document.getElementById('valBrowUp');
    const valBrowDown = document.getElementById('valBrowDown');

    // Inicial
    slEAR.value = State.config.ear_trigger_ratio;
    slMAR.value = State.config.mar_open_delta;
    slBrowUp.value = State.browKUp;
    slBrowDown.value = State.browKDown;

    valEAR.textContent = slEAR.value;
    valMAR.textContent = slMAR.value;
    valBrowUp.textContent = slBrowUp.value;
    valBrowDown.textContent = slBrowDown.value;

    // Eventos
    slEAR.addEventListener('input', e=>{ State.config.ear_trigger_ratio = parseFloat(e.target.value); valEAR.textContent = e.target.value; });
    slMAR.addEventListener('input', e=>{ State.config.mar_open_delta = parseFloat(e.target.value);   valMAR.textContent = e.target.value; });
    slBrowUp.addEventListener('input', e=>{ State.browKUp = parseFloat(e.target.value);               valBrowUp.textContent = e.target.value; });
    slBrowDown.addEventListener('input', e=>{ State.browKDown = parseFloat(e.target.value);           valBrowDown.textContent = e.target.value; });
  }

  // === Ciclo de vida ===
  async function start(){
    if (State.starting || State.running) return;
    State.starting = true;
    UI.status.textContent = 'Preparando…';

    // 1) Cargar config (una sola vez por ciclo)
    if (!State.config) await loadConfig();

    // 2) Iniciar/rehacer FaceMesh
    UI.status.textContent = 'Inicializando MediaPipe…';
    await MP.init(onResults);

    // 3) Canvas
    UI.status.textContent = 'Preparando lienzo…';
    setupCanvasSize();

    // 4) Sliders (tras tener config)
    setupDynamicSliders();

    // 5) Cámara (nueva instancia SIEMPRE)
    UI.status.textContent = 'Iniciando cámara…';
    await startCamera();

    // 6) Flags
    State.running = true;
    State.starting = false;
    UI.btnStart.disabled = true;
    UI.btnStop.disabled = false;
    UI.status.textContent = 'Procesando…';
  }

  async function stop(){
    if (!State.running && !State.starting) return;
    UI.status.textContent = 'Deteniendo…';
    State.running = false;

    // Parar cámara y flujo de video
    try { if (State.camera) State.camera.stop(); } catch {}
    State.camera = null;
    hardStopVideoStream();

    // Cerrar FaceMesh y limpiar callback
    try { await MP.close(); } catch {}

    // Limpiar canvas/UI
    try {
      State.canvasCtx && State.canvasCtx.clearRect(0,0,UI.overlay.width, UI.overlay.height);
    } catch {}
    UI.btnStart.disabled = false;
    UI.btnStop.disabled = true;
    UI.status.textContent = 'Detenido.';
  }

  function resetCounters(){
    State.blinkCount = 0;
    State.browCount = 0;
    State.mouthCount = 0;

    // reset estados
    State.isEyesClosed = false;
    State.eyeBelowFrames = 0;
    State.eyeAboveFrames = 0;

    State.isMouthOpen = false;
    State.mouthAboveFrames = 0;
    State.mouthBelowFrames = 0;

    State.isBrowRaised = false;
    State.browGapEMA = null;

    UI.countBlink.textContent = '0';
    UI.countBrow.textContent = '0';
    UI.countMouth.textContent = '0';
  }

  // Eventos UI
  UI.btnStart.addEventListener('click', start);
  UI.btnStop.addEventListener('click', stop);
  UI.btnReset.addEventListener('click', resetCounters);
  document.getElementById('year').textContent = new Date().getFullYear();
})();
