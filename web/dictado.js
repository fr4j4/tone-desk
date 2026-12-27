// El botón de dictar. Graba solo entre que lo tocas y lo vuelves a tocar; el texto se envía al asistente, o queda en el cuadro si la persona prefiere revisarlo.
import { t as _, tr } from '/idioma.js';
import { ui } from '/equipo.js';

const $ = (id) => document.getElementById(id);
const texto = (e, t) => { if (e.textContent !== t) e.textContent = t; };
const MAXIMO_S = 60, FRECUENCIA = 16000, FRECUENCIA_MAX = 48000;
/** Los navegadores solo dan el micrófono en una página segura: este PC cuenta como tal, y el teléfono sin cifrar no. */
const puedeOir = () => window.isSecureContext && !!navigator.mediaDevices?.getUserMedia && !!window.AudioWorkletNode;
const MOTIVOS = { NotAllowedError: () => _('El navegador no tiene permiso para usar el micrófono. Permítelo en el icono junto a la dirección de la página.'), NotFoundError: () => _('No encuentro ningún micrófono en este PC.'), TimeoutError: () => _('El micrófono no respondió. Prueba otra vez; si sigue igual, recarga la página.'), NotReadableError: () => _('Otro programa está usando el micrófono, o el sistema no deja abrirlo.') };

/** El sistema de sonido a veces no contesta nunca: mejor un error que quedarse esperando. */
const ESPERA_MS = 5000;
const aTiempo = (promesa) => { let reloj; return Promise.race([promesa, new Promise((_bien, mal) => { reloj = setTimeout(() => mal(new DOMException('', 'TimeoutError')), ESPERA_MS); })]).finally(() => clearTimeout(reloj)); };

const unir = (bloques, largo) => { const todo = new Int16Array(largo); let i = 0; for (const b of bloques) { todo.set(b, i); i += b.length; } return todo; };

export function iniciarDictado({ abrir, pedir, avisar, abrirConfig, crecer, enviar }) {
  const revisar = $('dic-revisar');
  revisar.checked = localStorage.getItem('dictado-revisar') === 'si';
  revisar.addEventListener('change', () => localStorage.setItem('dictado-revisar', revisar.checked ? 'si' : 'no'));
  const caja = $('ia-texto'), pide = caja.placeholder;
  /** Lo que había en el cuadro antes de dictar, y la última vuelta de texto pedida mientras habla. */
  let previo = '', vuelta = Promise.resolve();
  let dictado = null, conversacion = null, viva = null, fase = 'reposo', grabacion = null, vez = 0;

  /** Chrome convierte a 16000 por su cuenta; donde no se pueda, se envía como llega y convierte el servidor. */
  async function escuchar(flujo) {
    const abrir = async (opciones) => {
      // Sin salida de sonido: solo escucha, así no depende de que los parlantes respondan.
      const contexto = new AudioContext({ ...opciones, sinkId: { type: 'none' } });
      try {
        await aTiempo(contexto.audioWorklet.addModule('/microfono.js'));
        const nodo = new AudioWorkletNode(contexto, 'microfono', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
        contexto.createMediaStreamSource(flujo).connect(nodo);
        await aTiempo(contexto.resume());
        return { contexto, nodo };
      } catch (e) { void contexto.close(); throw e; }
    };
    try { return await abrir({ sampleRate: FRECUENCIA }); } catch { return abrir({}); }
  }
  function soltar() {
    const g = grabacion;
    grabacion = null;
    if (!g) return null;
    clearInterval(g.reloj);
    g.flujo.getTracks().forEach((p) => p.stop());
    void g.contexto?.close();
    return g;
  }
  function poner(nueva) {
    fase = nueva;
    const activo = fase !== 'reposo', b = $('ia-voz'), graba = fase === 'grabando';
    $('voz').hidden = !activo;
    $('ia-form').classList.toggle('dictando', activo);
    caja.readOnly = activo;
    caja.placeholder = activo ? _('Habla…') : tr(pide);
    $('ia-enviar').hidden = $('ia-conversar').hidden = activo;
    b.classList.toggle('grabando', graba);
    b.disabled = fase === 'pidiendo' || fase === 'escribiendo';
    b.replaceChildren(ui(graba ? 'parar' : 'microfono'));
    const nombre = graba ? _('Terminar el dictado') : _('Dictar');
    b.setAttribute('aria-label', nombre);
    b.title = nombre;
    $('voz-nivel').hidden = !graba;
    texto($('voz-dice'), { reposo: '', pidiendo: _('Abriendo…'), grabando: '0:00', escribiendo: _('Escribiendo…') }[fase]);
  }
  /** Muestra lo dicho detrás de lo que ya estaba escrito. */
  function mostrar(dicho) {
    caja.value = `${previo}${previo && dicho ? ' ' : ''}${dicho}`.slice(0, caja.maxLength);
    crecer();
    caja.scrollTop = caja.scrollHeight;
  }
  function terminar() { vez++; soltar(); if (fase !== 'reposo') mostrar(''); poner('reposo'); caja.focus(); }
  async function transcribir(g) {
    const r = await fetch('/api/dictado/transcribir', { method: 'POST', headers: { 'Content-Type': 'audio/pcm', 'X-Frecuencia': String(g.contexto.sampleRate) }, body: unir(g.bloques, g.muestras) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    return j.resultado.texto;
  }
  /** Mientras habla, vuelve a escribir todo lo que va: el modelo corrige lo anterior con lo que sigue. De a una vuelta. */
  async function adelantar(g) {
    await vuelta;
    while (grabacion === g) {
      if (g.muestras > g.contexto.sampleRate * 0.6 && g.muestras !== g.visto) {
        g.visto = g.muestras;
        vuelta = transcribir(g).then((dicho) => { if (grabacion === g && dicho) mostrar(dicho); }, () => undefined);
        await vuelta;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  async function empezar() {
    const mia = ++vez;
    previo = caja.value.trimEnd();
    poner('pidiendo');
    // Va cargando mientras hablas.
    void fetch('/api/dictado/preparar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => undefined);
    let flujo;
    try {
      flujo = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      if (mia !== vez) return flujo.getTracks().forEach((p) => p.stop());
      const g = grabacion = { flujo, bloques: [], muestras: 0, contexto: null, reloj: 0 };
      const { contexto, nodo } = await escuchar(flujo);
      if (mia !== vez) return void contexto.close();
      if (contexto.sampleRate > FRECUENCIA_MAX) { void contexto.close(); throw new Error('frecuencia'); }
      g.contexto = contexto;
      nodo.port.onmessage = ({ data }) => {
        if (grabacion !== g) return;
        g.bloques.push(data);
        g.muestras += data.length;
        let pico = 0;
        for (const x of data) pico = Math.max(pico, Math.abs(x));
        $('voz-nivel').style.transform = `scale(${(0.6 + Math.sqrt(pico / 32768) * 1.2).toFixed(2)})`;
      };
      flujo.getAudioTracks()[0].addEventListener('ended', () => { if (grabacion === g) void acabar(); });
      poner('grabando');
      void adelantar(g);
      g.reloj = setInterval(() => {
        const s = Math.floor(g.muestras / contexto.sampleRate);
        texto($('voz-dice'), `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
        if (s >= MAXIMO_S) { avisar(_('El dictado llega hasta un minuto. Puedes seguir con otro.')); void acabar(); }
      }, 250);
    } catch (e) {
      if (mia !== vez) return;
      flujo?.getTracks().forEach((p) => p.stop());
      terminar();
      avisar(MOTIVOS[e.name]?.() ?? _('No se pudo abrir el micrófono.'));
    }
  }

  async function acabar() {
    const mia = ++vez, g = soltar();
    if (!g?.contexto) return terminar();
    if (g.muestras < g.contexto.sampleRate * 0.3) { terminar(); return avisar(_('Fue muy corto. Toca el micrófono, habla y vuelve a tocarlo al terminar.')); }
    poner('escribiendo');
    let dicho = '', error = null;
    try {
      // El servidor escribe de a uno.
      await vuelta;
      dicho = await transcribir(g);
    } catch (e) { error = e instanceof TypeError ? _('No hay conexión con la app. Revisa que siga abierta en el PC.') : tr(e.message); }
    // Se canceló mientras escribía.
    if (mia !== vez) return;
    terminar();
    if (error) return avisar(error);
    if (!dicho) return avisar(_('No se oyó ninguna palabra. Revisa que el micrófono sea el correcto.'));
    mostrar(dicho);
    caja.setSelectionRange(caja.value.length, caja.value.length);
    // Lo que ya estaba a medio escribir no se envía sin que la persona lo pida.
    if (!previo && !revisar.checked) enviar();
  }

  // ---- Conversación: el micrófono queda abierto y el servidor separa las frases por los silencios. ----
  const TROZO_S = 0.25;
  async function conversar(auto) {
    $('d-conversar').close();
    if (viva || fase !== 'reposo') return;
    const c = viva = { id: null, flujo: null, contexto: null, bloques: [], muestras: 0, enviando: false };
    pintarConversacion();
    const reloj = setTimeout(() => { c.lenta = !c.flujo; pintarConversacion(); }, 2500);
    try {
      c.flujo = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      c.lenta = false;
      if (viva !== c) return callar(c);
      const { contexto, nodo } = await escuchar(c.flujo);
      c.contexto = contexto;
      if (viva !== c) return callar(c);
      const r = await pedir('conversacion/empezar', { auto, frecuencia: contexto.sampleRate });
      if (!r) return colgar(c);
      if (viva !== c) { callar(c); return void pedir('conversacion/terminar', {}); }
      c.id = r.id;
      atender(c, nodo);
      vigilar(c);
      pintarConversacion();
    } catch (e) { if (viva === c) { colgar(c); avisar(MOTIVOS[e.name]?.() ?? _('No se pudo abrir el micrófono.')); } else callar(c); } finally { clearTimeout(reloj); }
  }
  function atender(c, nodo) {
    const { contexto } = c;
    c.oido = Date.now();
    nodo.port.onmessage = ({ data }) => {
      if (viva !== c || c.contexto !== contexto) return;
      c.oido = Date.now();
      c.bloques.push(data);
      c.muestras += data.length;
      let pico = 0;
      for (const x of data) pico = Math.max(pico, Math.abs(x));
      $('conv-nivel').style.transform = `scale(${(0.6 + Math.sqrt(pico / 32768) * 1.2).toFixed(2)})`;
      if (c.muestras >= contexto.sampleRate * TROZO_S) void mandar(c);
    };
    const pista = c.flujo.getAudioTracks()[0];
    pista.addEventListener('ended', () => { if (viva === c && c.flujo.getAudioTracks()[0] === pista) terminarConversacion(); });
  }
  /** El sistema a veces deja de entregar sonido sin avisar. Se abre otra vez el micrófono antes de que el servidor corte. */
  function vigilar(c) {
    let antes = Date.now();
    c.vigia = setInterval(async () => {
      const ahora = Date.now(), tarde = ahora - antes > 2000;
      antes = ahora;
      // Si la que se atrasó fue la página, el sonido pendiente está por llegar.
      if (tarde || c.reabriendo || ahora - c.oido < 2000) return;
      c.reabriendo = true;
      const { sampleRate } = c.contexto;
      console.warn('El micrófono dejó de entregar sonido: lo abro otra vez.');
      try {
        callar(c);
        const pedido = navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
        // Si llega después de rendirse, no queda abierto.
        const soltar = () => void pedido.then((f) => f.getTracks().forEach((p) => p.stop()), () => undefined);
        c.flujo = await aTiempo(pedido).catch((e) => { soltar(); throw e; });
        const { contexto, nodo } = await escuchar(c.flujo);
        c.contexto = contexto;
        if (viva !== c) return callar(c);
        if (contexto.sampleRate !== sampleRate) throw new Error('frecuencia');
        atender(c, nodo);
      } catch (e) {
        if (viva === c) { terminarConversacion(); avisar(MOTIVOS[e.name]?.() ?? _('No se pudo abrir el micrófono.')); } else callar(c);
      } finally { c.reabriendo = false; antes = Date.now(); }
    }, 1000);
  }
  /** Un envío a la vez y en orden. Lo que se junta mientras tanto va en el siguiente. */
  async function mandar(c) {
    if (c.enviando || viva !== c) return;
    c.enviando = true;
    const todo = unir(c.bloques, c.muestras);
    c.bloques = [];
    c.muestras = 0;
    try {
      const r = await fetch('/api/conversacion/audio', { method: 'POST', headers: { 'Content-Type': 'audio/pcm', 'X-Frecuencia': String(c.contexto.sampleRate), 'X-Conversacion': c.id }, body: todo, signal: AbortSignal.timeout(ESPERA_MS) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
    } catch (e) { if (viva === c) { colgar(c); if (e instanceof TypeError || e.name === 'TimeoutError') avisar(_('No hay conexión con la app. Revisa que siga abierta en el PC.')); } }
    c.enviando = false;
  }
  function callar(c) { c.flujo?.getTracks().forEach((p) => p.stop()); if (c.contexto && c.contexto.state !== 'closed') void c.contexto.close(); }
  function colgar(c) { if (viva === c) viva = null; clearInterval(c.vigia); callar(c); pintarConversacion(); }
  function terminarConversacion() { if (!viva) return; colgar(viva); void pedir('conversacion/terminar', {}); }
  function pintarConversacion() {
    const abierta = viva !== null;
    $('conversando').hidden = !abierta;
    $('ia-voz').hidden = $('ia-conversar').hidden = abierta || !puedeOir() || dictado?.estado === 'no-disponible';
    texto($('conv-dice'), !viva?.id ? (viva?.lenta ? _('Permite el micrófono en el navegador') : _('Abriendo…')) : conversacion?.hablando ? _('Te oigo…') : _('Te escucho'));
    texto($('conv-va'), viva?.id ? conversacion?.va ?? '' : '');
    $('conv-va').hidden = !$('conv-va').textContent;
    $('conv-solo').checked = conversacion?.auto === true;
    $('conv-solo').disabled = !viva?.id;
  }
  $('ia-conversar').addEventListener('click', () => {
    if (fase !== 'reposo') return;
    if (dictado?.estado !== 'listo') return void abrirConfig('dictado');
    abrir('d-conversar');
  });
  $('conversar-solo').addEventListener('click', () => conversar(true));
  $('conversar-preguntar').addEventListener('click', () => conversar(false));
  $('conv-terminar').addEventListener('click', terminarConversacion);
  $('conv-solo').addEventListener('change', () => pedir('conversacion/aplicar', { auto: $('conv-solo').checked }));

  $('ia-voz').addEventListener('click', () => {
    if (fase === 'grabando') return void acabar();
    if (fase !== 'reposo' || viva) return;
    if (dictado?.estado !== 'listo') return void abrirConfig('dictado');
    void empezar();
  });
  // Lo que se ve mientras habla todavía no es un pedido.
  $('ia-form').addEventListener('submit', (e) => { if (fase !== 'reposo') { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  $('voz-cancelar').addEventListener('click', terminar);
  document.addEventListener('keydown', (e) => {
    if (fase === 'reposo') return;
    if (e.key === 'Escape') { e.preventDefault(); terminar(); }
  });
  window.addEventListener('pagehide', () => { if (fase !== 'reposo') terminar(); if (viva) colgar(viva); });
  $('dic-boton').addEventListener('click', () => pedir({ falta: 'dictado/descargar', bajando: 'dictado/cancelar', listo: 'dictado/quitar' }[dictado.estado], {}));

  return function pintar(d, c) {
    dictado = d;
    conversacion = c;
    // La terminó el servidor: por la voz, por tiempo o porque el motor se detuvo.
    if (viva?.id && c?.id !== viva.id) colgar(viva);
    const oye = puedeOir(), { estado, bytes } = d, mb = Math.round(bytes / 1e6);
    if (fase === 'reposo') pintarConversacion();
    $('dic-ahora').classList.toggle('ok', estado === 'listo');
    $('dic-ahora').hidden = !oye;
    $('dic-telefono').hidden = oye;
    $('dic-revisar-caja').hidden = !oye || estado !== 'listo';
    texto($('dic-estado'), { listo: _('Listo para usar'), falta: _('Sin descargar'), bajando: _('Descargando…'), 'no-disponible': _('No está para este sistema') }[estado]);
    texto($('dic-detalle'), estado === 'bajando' ? _('{0} % de {1} MB', d.avance, mb) : estado === 'falta' ? _('Se descarga una sola vez: {0} MB. Después funciona sin internet.', mb) : estado === 'listo' ? _('Toca el micrófono junto al cuadro del chat, habla y tócalo otra vez. Ocupa {0} MB.', mb) : _('Por ahora funciona solo en Linux.'));
    $('dic-boton').hidden = estado === 'no-disponible';
    texto($('dic-boton'), { falta: _('Descargar'), bajando: _('Cancelar'), listo: _('Quitar de este PC') }[estado] ?? '');
    $('dic-avance').hidden = !oye || estado !== 'bajando';
    $('dic-avance').value = d.avance ?? 0;
  };
}
