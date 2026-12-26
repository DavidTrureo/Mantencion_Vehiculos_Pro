import React, { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../services/api';
import { useNavigate } from 'react-router-dom';
import { 
  Bot, 
  Sparkles, 
  AlertTriangle, 
  CheckCircle2, 
  Wrench, 
  DollarSign, 
  TrendingUp, 
  Send, 
  HelpCircle,
  FileText,
  ShieldCheck,
  Zap,
  Activity,
  Key,
  Globe,
  Settings,
  X,
  Check,
  Info,
  RefreshCw,
  Mic,
  Square,
  Volume2,
  Brain,
  ThumbsUp,
  ThumbsDown,
  GraduationCap,
  BookmarkPlus
} from 'lucide-react';
import Toast from '../components/Toast';
import { 
  consultCopilotoIA,
  consultCopilotoAudioIA,
  getGeminiApiKey, 
  saveGeminiApiKey 
} from '../services/aiCopilotService';
import {
  ACOUSTIC_ZONES,
  blobToBase64,
  extractFrequencyBands,
  getSupportedAudioMimeType,
  summarizeAcousticSamples
} from '../services/acousticDiagnosisService';

const PRESET_SYMPTOMS = [
  { label: 'Chirrido agudo al frenar', cat: 'Frenos' },
  { label: 'Vibración en el volante a > 80 km/h', cat: 'Dirección / Suspensión' },
  { label: 'Pérdida de potencia en subidas', cat: 'Inyección / Motor' },
  { label: 'Consumo excesivo de combustible', cat: 'Inyectores / Sensores' },
  { label: 'Humo negro o azulado en escape', cat: 'Combustión / Aceite' },
  { label: 'Tironeo al cambiar de marcha', cat: 'Transmisión / Embrague' },
  { label: 'Testigo Check Engine encendido', cat: 'Electrónica / Sensores' },
  { label: 'Arranque pesado en frío', cat: 'Batería / Alternador' },
];

const CopilotoIA = () => {
  const navigate = useNavigate();
  const [vehicles, setVehicles] = useState([]);
  const [loadingVehicles, setLoadingVehicles] = useState(true);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [symptomText, setSymptomText] = useState('');
  const [selectedPresets, setSelectedPresets] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [diagnosticResult, setDiagnosticResult] = useState(null);
  const [toast, setToast] = useState(null);

  // Chatbot state
  const [chatMessages, setChatMessages] = useState([
    {
      sender: 'ai',
      text: '¡Hola! Soy tu Copiloto IA Mecánico de VehículosPro. Mi función está restringida exclusivamente a diagnóstico automotriz, mecánica y mantenimiento de flota, respaldado con evidencia empírica de foros y boletines técnicos de la marca. ¿Qué anomalía, sonido o síntoma deseas evaluar?'
    }
  ]);
  const [inputChat, setInputChat] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = useState(getGeminiApiKey());
  const [isLiveConnected, setIsLiveConnected] = useState(!!getGeminiApiKey());

  // Autoaprendizaje / Memoria Evolutiva (PostgreSQL)
  const [copilotStats, setCopilotStats] = useState({ totalConocimientos: 0, aprendidosPorEquipo: 0, totalUsos: 0 });
  const [suggestions, setSuggestions] = useState([]);
  const [showTeachModal, setShowTeachModal] = useState(false);
  const [teachForm, setTeachForm] = useState({ pregunta: '', palabrasClave: '', marcaModelo: '', respuesta: '' });
  const [savingTeach, setSavingTeach] = useState(false);

  // Diagnóstico Acústico por Micrófono (Web Audio API + FFT)
  const [acousticZone, setAcousticZone] = useState('motor');
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveBands, setLiveBands] = useState({ lowPct: 0, midPct: 0, highPct: 0, dominantHz: 0, level: 0 });
  const [recordedAudio, setRecordedAudio] = useState(null); // { url, base64, mimeType, profile }
  const [analyzingAudio, setAnalyzingAudio] = useState(false);

  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);
  const timerRef = useRef(null);
  const samplesRef = useRef([]);
  const chunksRef = useRef([]);
  const startTimeRef = useRef(0);

  const handleSaveApiKey = (e) => {
    e.preventDefault();
    saveGeminiApiKey(geminiKeyInput);
    setIsLiveConnected(!!geminiKeyInput.trim());
    setShowKeyModal(false);
    setToast({
      message: geminiKeyInput.trim() 
        ? '¡API Key de Google Gemini guardada! El Copiloto responderá con IA generativa en vivo.' 
        : 'API Key removida. El Copiloto operará con el motor empírico local.',
      type: 'success'
    });
  };

  const loadFleet = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoadingVehicles(true);
    try {
      const list = await api.getTodosLosVehiculos();
      const validList = Array.isArray(list) ? list : [];
      setVehicles(validList);
      if (validList.length > 0) {
        setSelectedVehicleId(prev => {
          const exists = validList.some(v => String(v.id) === String(prev));
          return exists ? prev : String(validList[0].id);
        });
      } else {
        setSelectedVehicleId('');
      }
    } catch (e) {
      console.error("Error al cargar flota para IA:", e);
      if (!isSilent) {
        setToast({ message: 'No se pudo sincronizar la flota de vehículos.', type: 'error' });
      }
    } finally {
      if (!isSilent) setLoadingVehicles(false);
    }
  }, []);

  useEffect(() => {
    loadFleet(false);

    const handleFocusSync = () => loadFleet(true);
    window.addEventListener('focus', handleFocusSync);
    document.addEventListener('visibilitychange', handleFocusSync);

    return () => {
      window.removeEventListener('focus', handleFocusSync);
      document.removeEventListener('visibilitychange', handleFocusSync);
    };
  }, [loadFleet]);

  const cleanupAudioResources = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(t => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupAudioResources();
    };
  }, [cleanupAudioResources]);

  const loadCopilotMemory = useCallback(async () => {
    try {
      const [st, sug] = await Promise.all([
        api.getStatsCopilot().catch(() => null),
        api.getSugerenciasCopilot().catch(() => [])
      ]);
      if (st) setCopilotStats(st);
      if (Array.isArray(sug)) setSuggestions(sug);
    } catch {
      // Silencioso si está sin conexión
    }
  }, []);

  useEffect(() => {
    loadCopilotMemory();
  }, [loadCopilotMemory]);

  const handleVoteMessage = async (msgIdx, conocimientoId, util) => {
    if (!conocimientoId) return;
    try {
      await api.votarCopilot(conocimientoId, util);
      setChatMessages(prev => prev.map((m, i) => i === msgIdx ? { ...m, voted: util ? 'up' : 'down' } : m));
      setToast({
        message: util ? '¡Gracias! El Copiloto reforzó esta solución en su memoria.' : 'Feedback registrado para mejorar futuras respuestas.',
        type: 'success'
      });
    } catch {
      setToast({ message: 'No se pudo registrar el voto en este momento.', type: 'error' });
    }
  };

  const handleQuickLearnMessage = async (msgIdx, msg) => {
    if (!msg?.originalQuestion || !msg?.text) return;
    try {
      const marcaModelo = activeVehicle ? `${activeVehicle.marca || ''} ${activeVehicle.modelo || ''}`.trim() : 'GENERAL';
      const saved = await api.enseniarCopilot({
        pregunta: msg.originalQuestion,
        respuesta: msg.text,
        marcaModelo: marcaModelo || 'GENERAL',
        categoria: 'APRENDIDA'
      });
      setChatMessages(prev => prev.map((m, i) => i === msgIdx ? { ...m, canLearn: false, autoLearned: true, conocimientoId: saved?.id || null } : m));
      loadCopilotMemory();
      setToast({ message: '¡Solución guardada en la memoria evolutiva de la flota!', type: 'success' });
    } catch {
      setToast({ message: 'No se pudo guardar en la memoria del servidor.', type: 'error' });
    }
  };

  const handleSubmitTeach = async (e) => {
    e.preventDefault();
    if (!teachForm.pregunta.trim() || !teachForm.respuesta.trim()) {
      setToast({ message: 'Indica al menos la pregunta y la solución verificada.', type: 'warning' });
      return;
    }
    setSavingTeach(true);
    try {
      await api.enseniarCopilot({
        pregunta: teachForm.pregunta,
        palabrasClave: teachForm.palabrasClave,
        marcaModelo: teachForm.marcaModelo || (activeVehicle ? `${activeVehicle.marca} ${activeVehicle.modelo}`.trim() : 'GENERAL'),
        respuesta: teachForm.respuesta,
        categoria: 'APRENDIDA'
      });
      setShowTeachModal(false);
      setTeachForm({ pregunta: '', palabrasClave: '', marcaModelo: '', respuesta: '' });
      loadCopilotMemory();
      setToast({ message: '¡Conocimiento enseñado al Copiloto! Ya está disponible para toda la flota.', type: 'success' });
    } catch (err) {
      setToast({ message: err.message || 'Error al guardar conocimiento.', type: 'error' });
    } finally {
      setSavingTeach(false);
    }
  };

  const stopAcousticRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingAudio(false);
  }, []);

  const startAcousticRecording = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setToast({ message: 'Tu navegador o dispositivo no soporta captura de micrófono.', type: 'error' });
      return;
    }

    try {
      if (recordedAudio?.url) {
        URL.revokeObjectURL(recordedAudio.url);
      }
      setRecordedAudio(null);
      samplesRef.current = [];
      chunksRef.current = [];
      setRecordingSeconds(0);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: true
        }
      });
      mediaStreamRef.current = stream;

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const sampleFft = () => {
        analyser.getByteFrequencyData(freqData);
        const bands = extractFrequencyBands(freqData, audioCtx.sampleRate, analyser.fftSize);
        samplesRef.current.push(bands);
        setLiveBands(bands);
        rafRef.current = requestAnimationFrame(sampleFft);
      };
      rafRef.current = requestAnimationFrame(sampleFft);

      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const elapsedSec = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
        cleanupAudioResources();
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        const profile = summarizeAcousticSamples(samplesRef.current, elapsedSec);

        try {
          const base64 = await blobToBase64(blob);
          const url = URL.createObjectURL(blob);
          setRecordedAudio({ url, base64, mimeType: finalMime, profile });
          setToast({ message: `Audio capturado (${elapsedSec}s). Listo para analizar.`, type: 'success' });
        } catch (err) {
          console.error('Error procesando audio grabado:', err);
          setToast({ message: 'No se pudo procesar el audio capturado.', type: 'error' });
        }
      };

      startTimeRef.current = Date.now();
      recorder.start(250);
      setIsRecordingAudio(true);

      timerRef.current = setInterval(() => {
        const sec = Math.floor((Date.now() - startTimeRef.current) / 1000);
        setRecordingSeconds(sec);
        if (sec >= 10) {
          stopAcousticRecording();
        }
      }, 250);
    } catch (err) {
      cleanupAudioResources();
      setIsRecordingAudio(false);
      console.error('Error al acceder al micrófono:', err);
      setToast({
        message: 'Permiso de micrófono denegado o no disponible. Habilítalo para grabar el sonido del motor.',
        type: 'error'
      });
    }
  };

  const handleAnalyzeRecordedAudio = async () => {
    if (!recordedAudio || analyzingAudio) return;
    setAnalyzingAudio(true);
    setIsChatLoading(true);

    const zoneLabel = ACOUSTIC_ZONES.find(z => z.id === acousticZone)?.label || 'Motor / Capó';
    const p = recordedAudio.profile;
    const userSummary = `🎙️ [Audio grabado: ${p.durationSec}s en ${zoneLabel} | Bajas ${p.lowPct}% · Medias ${p.midPct}% · Altas ${p.highPct}% · Pico ~${p.dominantHz} Hz]`;
    const newHistory = [...chatMessages, { sender: 'user', text: userSummary }];
    setChatMessages(newHistory);

    try {
      const response = await consultCopilotoAudioIA({
        vehicle: activeVehicle,
        audioBase64: recordedAudio.base64,
        mimeType: recordedAudio.mimeType,
        acousticProfile: p,
        zone: acousticZone
      });

      setChatMessages([
        ...newHistory,
        {
          sender: 'ai',
          text: response.text,
          isGeminiLive: response.isGeminiLive
        }
      ]);
      setToast({ message: 'Pronóstico acústico generado en el Copiloto IA.', type: 'success' });
    } catch (err) {
      console.error('Error en diagnóstico acústico:', err);
      setToast({ message: 'Error al analizar el sonido del vehículo.', type: 'error' });
    } finally {
      setAnalyzingAudio(false);
      setIsChatLoading(false);
    }
  };

  const activeVehicle = vehicles.find(v => String(v.id) === String(selectedVehicleId)) || null;

  const togglePreset = (label) => {
    setSelectedPresets(prev => 
      prev.includes(label) ? prev.filter(p => p !== label) : [...prev, label]
    );
  };

  // Motor de Análisis Predictivo IA
  const handleAnalyzeDiagnosis = () => {
    if (!activeVehicle) {
      setToast({ message: 'Seleccione un vehículo para evaluar.', type: 'warning' });
      return;
    }

    const fullSymptoms = [...selectedPresets, symptomText.trim()].filter(Boolean).join('. ');
    if (!fullSymptoms) {
      setToast({ message: 'Indique al menos un síntoma o seleccione una anomalía.', type: 'warning' });
      return;
    }

    setAnalyzing(true);
    setDiagnosticResult(null);

    // Simulación de inferencia predictiva basada en odometría y síntomas
    setTimeout(() => {
      const km = activeVehicle.kilometraje || 0;
      let diagnosis = {
        vehiculo: `${activeVehicle.marca} ${activeVehicle.modelo} (${activeVehicle.patente || 'S/P'})`,
        odometro: km,
        severidad: 'MODERADA', // CRITICA | MODERADA | PREVENTIVA
        fallaProbable: '',
        explicacion: '',
        piezasSugeridas: [],
        costoEstimadoCLP: '',
        ahorroPreventivoCLP: '',
        accionesTaller: []
      };

      const symLower = fullSymptoms.toLowerCase();

      if (symLower.includes('fren') || symLower.includes('chirrido')) {
        diagnosis.severidad = km > 100000 ? 'CRITICA' : 'MODERADA';
        diagnosis.fallaProbable = 'Desgaste crítico en pastillas de freno y alabeo térmico de discos delanteros';
        diagnosis.explicacion = `Dado que el vehículo tiene ${km.toLocaleString()} km, las pastillas han alcanzado su ciclo límite de fricción. El chirrido metálico indica que el sensor acústico de desgaste está rozando el disco. Si no se interviene de inmediato, rayará los rotores duplicando el costo de reparación.`;
        diagnosis.piezasSugeridas = ['Juego de pastillas de freno cerámicas', 'Rectificado o cambio de discos ventilados', 'Líquido de frenos DOT 4'];
        diagnosis.costoEstimadoCLP = '$75.000 - $130.000 CLP';
        diagnosis.ahorroPreventivoCLP = '$380.000 CLP (al evitar rotura de cáliper y rectificación mayor)';
        diagnosis.accionesTaller = [
          'Medir espesor de pastillas con micrómetro (límite mínimo legal: 3mm)',
          'Verificar desbalanceo axial de discos con reloj comparador',
          'Purgar y reemplazar líquido de frenos con prueba de humedad'
        ];
      } else if (symLower.includes('vibrac') || symLower.includes('volante')) {
        diagnosis.severidad = 'MODERADA';
        diagnosis.fallaProbable = 'Desbalanceo dinámico de neumáticos y holgura en bujes o terminales de dirección';
        diagnosis.explicacion = `A velocidades superiores a 80 km/h, la vibración sostenida en la columna de dirección genera fatiga prematura en la cremallera y terminales de dirección. Requiere alineación y balanceo computarizado de 4 ruedas.`;
        diagnosis.piezasSugeridas = ['Balanceo dinámico 4 ruedas', 'Alineación computarizada delantera/trasera', 'Bujes de horquilla'];
        diagnosis.costoEstimadoCLP = '$35.000 - $65.000 CLP';
        diagnosis.ahorroPreventivoCLP = '$280.000 CLP (evita desgaste irregular de 2 neumáticos nuevos)';
        diagnosis.accionesTaller = [
          'Revisar juego en rótulas y terminales de barra estabilizadora',
          'Balancear llantas y verificar deformaciones en banda de rodadura',
          'Alinear convergencia según especificaciones de fábrica'
        ];
      } else if (symLower.includes('potencia') || symLower.includes('humo') || symLower.includes('combustible')) {
        diagnosis.severidad = 'CRITICA';
        diagnosis.fallaProbable = 'Obstrucción en circuito de inyección o saturación de filtro de aire/combustible';
        diagnosis.explicacion = `Con ${km.toLocaleString()} km, la mezcla aire/combustible está descompensada. Esto genera acumulación de carbonilla en válvulas y riesgo de daño al sensor de oxígeno y convertidor catalítico.`;
        diagnosis.piezasSugeridas = ['Limpieza por ultrasonido de inyectores', 'Filtro de combustible', 'Filtro de aire de alto flujo', 'Bujías de iridio'];
        diagnosis.costoEstimadoCLP = '$90.000 - $160.000 CLP';
        diagnosis.ahorroPreventivoCLP = '$650.000 CLP (evita reemplazo de convertidor catalítico)';
        diagnosis.accionesTaller = [
          'Escanear códigos de falla OBD-II (revisar códigos P0171 / P0300)',
          'Probar presión de riel de combustible en ralentí y carga',
          'Reemplazar bujías y filtros de admisión'
        ];
      } else {
        diagnosis.severidad = 'PREVENTIVA';
        diagnosis.fallaProbable = 'Desgaste acumulativo por kilometraje operacional y mantención preventiva periódica';
        diagnosis.explicacion = `El reporte técnico coincide con el intervalo de inspección programada para vehículos de flota con ${km.toLocaleString()} km. Se recomienda una revisión general de 25 puntos de seguridad antes de asignar nuevas rutas.`;
        diagnosis.piezasSugeridas = ['Revisión general de fluidos', 'Inspección de tren delantero', 'Batería y estado de carga'];
        diagnosis.costoEstimadoCLP = '$45.000 - $85.000 CLP';
        diagnosis.ahorroPreventivoCLP = '$450.000 CLP en paradas no programadas en carretera';
        diagnosis.accionesTaller = [
          'Revisión visual de fugas en cárter y caja de cambios',
          'Comprobación de voltaje en alternador (> 13.8V en carga)',
          'Inspección de estado de mangueras y correas de accesorios'
        ];
      }

      setDiagnosticResult(diagnosis);
      setAnalyzing(false);
      setToast({ message: 'Diagnóstico predictivo de IA generado exitosamente.', type: 'success' });
    }, 1200);
  };

  // Chat con el copiloto
  const sendChatQuery = async (userText) => {
    if (!userText.trim() || isChatLoading) return;
    const cleanText = userText.trim();
    const newHistory = [...chatMessages, { sender: 'user', text: cleanText }];
    setChatMessages(newHistory);
    setInputChat('');
    setIsChatLoading(true);

    try {
      const response = await consultCopilotoIA({
        vehicle: activeVehicle,
        userQuery: cleanText,
        chatHistory: chatMessages
      });

      setChatMessages([
        ...newHistory,
        {
          sender: 'ai',
          text: response.text,
          isGeminiLive: response.isGeminiLive,
          isRefusal: response.isRefusal,
          isLiveFleet: response.isLiveFleet,
          isLearnedMemory: response.isLearnedMemory,
          autoLearned: response.autoLearned,
          conocimientoId: response.conocimientoId || null,
          canLearn: response.canLearn || false,
          originalQuestion: response.originalQuestion || cleanText
        }
      ]);
      if (response.autoLearned || response.isLearnedMemory) {
        loadCopilotMemory();
      }
    } catch (err) {
      console.error("Error en consulta de chat IA:", err);
      setChatMessages([
        ...newHistory,
        {
          sender: 'ai',
          text: 'Ocurrió un inconveniente al procesar la consulta técnica. Por favor reintenta tu pregunta sobre el vehículo.'
        }
      ]);
    } finally {
      setIsChatLoading(false);
    }
  };

  const handleSendChat = async (e) => {
    e.preventDefault();
    await sendChatQuery(inputChat);
  };

  return (
    <div style={{ animation: 'fadeIn 0.3s ease-out' }}>
      
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Sparkles size={28} color="#a855f7" />
            Copiloto IA: Diagnóstico Predictivo de Flota
          </h1>
          <p style={{ color: 'var(--text-secondary)' }}>
            Inteligencia Artificial aplicada para predecir fallas mecánicas, estimar presupuestos de reparación y optimizar costos de flota
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <span className="badge" style={{ backgroundColor: 'rgba(168, 85, 247, 0.15)', color: '#c084fc', border: '1px solid rgba(168, 85, 247, 0.3)', padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Zap size={14} />
            Motor IA v2.4 Activo
          </span>
        </div>
      </div>

      {/* Grid Principal: Formulario de Diagnóstico IA + Chatbot */}
      <div className="responsive-grid copiloto-main-grid" style={{ marginBottom: '2rem' }}>
        
        {/* Columna Izquierda: Asistente de Diagnóstico */}
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Activity size={20} color="#a855f7" />
              Análisis Predictivo de Fallas Mecánicas
            </h3>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Basado en Odómetro y Telemetría</span>
          </div>

          {/* 1. Seleccionar Vehículo */}
          <div className="form-group" style={{ margin: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <label className="form-label" style={{ margin: 0 }}>Vehículo de la Flota a Evaluar</label>
                {loadingVehicles && (
                  <span style={{ fontSize: '0.75rem', color: '#94a3b8', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    <RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Cargando móviles...
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                {activeVehicle && (
                  <span 
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      background: 'rgba(56, 189, 248, 0.15)',
                      color: '#38bdf8',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      padding: '0.15rem 0.5rem',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      letterSpacing: '0.05em'
                    }}
                  >
                    🏷️ Patente: {activeVehicle.patente || 'Sin Patente'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => loadFleet(false)}
                  title="Recargar vehículos de la flota desde la base de datos"
                  style={{
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    color: '#94a3b8',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem'
                  }}
                >
                  <RefreshCw size={12} style={loadingVehicles ? { animation: 'spin 1s linear infinite' } : {}} />
                  <span>Recargar</span>
                </button>
              </div>
            </div>
            <select
              className="form-input form-select"
              value={selectedVehicleId}
              onChange={(e) => setSelectedVehicleId(e.target.value)}
              disabled={loadingVehicles}
              style={{ fontWeight: 600, cursor: loadingVehicles ? 'wait' : 'pointer' }}
            >
              {loadingVehicles ? (
                <option value="">⏳ Conectando con la base de datos y cargando flota...</option>
              ) : vehicles.length === 0 ? (
                <option value="">⚠️ No hay vehículos registrados en la flota (Clic en Recargar)</option>
              ) : (
                <>
                  <option value="">-- Seleccione un vehículo de la flota ({vehicles.length} disponibles) --</option>
                  {vehicles.map(v => (
                    <option key={v.id} value={v.id}>
                      🚗 {v.marca} {v.modelo} · [{v.patente || 'Sin Patente'}] [{(v.kilometraje ?? 0).toLocaleString()} km] · Conductor: {v.propietarioNombre || 'Sin asignar'}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>

          {/* 2. Síntomas Frecuentes Rápidos */}
          <div>
            <label className="form-label" style={{ marginBottom: '0.5rem', display: 'block' }}>
              Seleccionar Síntomas o Anomalías Observadas:
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {PRESET_SYMPTOMS.map((p, idx) => {
                const isSelected = selectedPresets.includes(p.label);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => togglePreset(p.label)}
                    style={{
                      padding: '0.4rem 0.75rem',
                      borderRadius: 'var(--radius-full)',
                      fontSize: '0.75rem',
                      fontWeight: 500,
                      cursor: 'pointer',
                      border: isSelected ? '1px solid #a855f7' : '1px solid var(--border-color)',
                      backgroundColor: isSelected ? 'rgba(168, 85, 247, 0.2)' : 'rgba(255,255,255,0.02)',
                      color: isSelected ? '#ffffff' : 'var(--text-secondary)',
                      transition: 'all 0.2s'
                    }}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Descripción Libre del Chofer / Taller */}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Notas Adicionales del Conductor o Taller (Opcional)</label>
            <textarea
              className="form-input"
              rows={3}
              placeholder="Ejemplo: El vehículo emite un silbido al acelerar y el pedal de embrague vibra al soltarlo..."
              value={symptomText}
              onChange={(e) => setSymptomText(e.target.value)}
              style={{ resize: 'vertical' }}
            />
          </div>

          {/* Botón de Ejecución de IA */}
          <button
            className="btn btn-primary"
            onClick={handleAnalyzeDiagnosis}
            disabled={analyzing}
            style={{
              padding: '0.85rem',
              background: 'linear-gradient(135deg, #9333ea, #3b82f6)',
              border: 'none',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem'
            }}
          >
            {analyzing ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <div style={{ width: '16px', height: '16px', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#ffffff', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                <span>Analizando Odometría y Patrones Mecánicos con IA...</span>
              </div>
            ) : (
              <>
                <Sparkles size={18} />
                <span>Generar Diagnóstico Predictivo con IA</span>
              </>
            )}
          </button>

          {/* Módulo de Diagnóstico Acústico por Micrófono */}
          <div style={{ marginTop: '0.5rem', padding: '0.9rem', borderRadius: 'var(--radius-md)', backgroundColor: 'rgba(16, 185, 129, 0.06)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.55rem', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.88rem', color: '#34d399' }}>
                <Mic size={16} />
                <span>Escáner Acústico de Motor (Micrófono)</span>
              </div>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Gratis · FFT + IA</span>
            </div>

            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
              {ACOUSTIC_ZONES.map(z => (
                <button
                  key={z.id}
                  type="button"
                  disabled={isRecordingAudio}
                  onClick={() => setAcousticZone(z.id)}
                  style={{
                    padding: '0.25rem 0.55rem',
                    fontSize: '0.72rem',
                    borderRadius: 'var(--radius-sm)',
                    border: acousticZone === z.id ? '1px solid #34d399' : '1px solid var(--border-color)',
                    backgroundColor: acousticZone === z.id ? 'rgba(16, 185, 129, 0.18)' : 'rgba(255,255,255,0.03)',
                    color: acousticZone === z.id ? '#6ee7b7' : 'var(--text-secondary)',
                    cursor: isRecordingAudio ? 'not-allowed' : 'pointer'
                  }}
                >
                  {z.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
              {!isRecordingAudio ? (
                <button
                  type="button"
                  onClick={startAcousticRecording}
                  className="btn btn-secondary"
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem', borderColor: 'rgba(16, 185, 129, 0.4)', color: '#6ee7b7', fontSize: '0.82rem' }}
                >
                  <Mic size={15} />
                  <span>{recordedAudio ? 'Grabar de nuevo (máx 10s)' : 'Grabar sonido del vehículo (10s)'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopAcousticRecording}
                  className="btn btn-danger"
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem', fontSize: '0.82rem' }}
                >
                  <Square size={14} />
                  <span>Detener grabación ({recordingSeconds}s / 10s)</span>
                </button>
              )}
            </div>

            {isRecordingAudio && (
              <div style={{ marginTop: '0.65rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                  <span>Bajas {liveBands.lowPct}% · Medias {liveBands.midPct}% · Altas {liveBands.highPct}%</span>
                  <span style={{ color: '#34d399', fontWeight: 700 }}>{liveBands.dominantHz} Hz</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.35rem', height: '8px' }}>
                  <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ width: `${liveBands.lowPct}%`, height: '100%', background: '#f59e0b', transition: 'width 0.1s' }} />
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ width: `${liveBands.midPct}%`, height: '100%', background: '#3b82f6', transition: 'width 0.1s' }} />
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ width: `${liveBands.highPct}%`, height: '100%', background: '#10b981', transition: 'width 0.1s' }} />
                  </div>
                </div>
              </div>
            )}

            {recordedAudio && !isRecordingAudio && (
              <div style={{ marginTop: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <audio controls src={recordedAudio.url} style={{ width: '100%', height: '34px' }} />
                <button
                  type="button"
                  disabled={analyzingAudio}
                  onClick={handleAnalyzeRecordedAudio}
                  className="btn btn-primary"
                  style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem', background: 'linear-gradient(135deg, #059669, #0284c7)', border: 'none', fontSize: '0.82rem', fontWeight: 700 }}
                >
                  <Volume2 size={15} />
                  <span>{analyzingAudio ? 'Analizando frecuencias y sonido...' : 'Diagnosticar sonido en Copiloto IA'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Columna Derecha: Chat Copiloto IA de Flota */}
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', height: '620px', padding: 0, overflow: 'hidden' }}>
          
          {/* Header del Chat */}
          <div style={{ padding: '0.85rem 1.15rem', borderBottom: '1px solid var(--border-color)', backgroundColor: 'rgba(0,0,0,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: 'rgba(168, 85, 247, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(168, 85, 247, 0.3)' }}>
                <Bot size={20} color="#a855f7" />
              </div>
              <div>
                <h4 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span>Copiloto Mecánico IA</span>
                  {activeVehicle && (
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', backgroundColor: 'rgba(255,255,255,0.06)', padding: '0.1rem 0.45rem', borderRadius: '4px' }}>
                      {activeVehicle.marca} {activeVehicle.modelo}
                    </span>
                  )}
                </h4>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.15rem' }}>
                  {isLiveConnected ? (
                    <span style={{ fontSize: '0.7rem', color: '#10b981', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10b981', boxShadow: '0 0 6px #10b981' }}></span>
                      ✨ Gemini Flash (En vivo)
                    </span>
                  ) : (
                    <span style={{ fontSize: '0.7rem', color: '#60a5fa', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                      <Globe size={11} />
                      Motor Empírico Local (Foros & TSB)
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {copilotStats.totalConocimientos > 0 && (
                <span style={{ fontSize: '0.7rem', color: '#34d399', backgroundColor: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.25)', padding: '0.25rem 0.5rem', borderRadius: 'var(--radius-sm)', display: 'flex', alignItems: 'center', gap: '0.3rem', fontWeight: 600 }} title="Conocimientos guardados en PostgreSQL">
                  <Brain size={12} />
                  {copilotStats.totalConocimientos} en memoria
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  setTeachForm(prev => ({
                    ...prev,
                    marcaModelo: activeVehicle ? `${activeVehicle.marca} ${activeVehicle.modelo}`.trim() : ''
                  }));
                  setShowTeachModal(true);
                }}
                className="btn btn-secondary"
                style={{
                  padding: '0.35rem 0.6rem',
                  fontSize: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  borderRadius: 'var(--radius-sm)',
                  borderColor: 'rgba(16, 185, 129, 0.35)',
                  color: '#6ee7b7'
                }}
                title="Enseñar solución real de taller al Copiloto"
              >
                <GraduationCap size={13} />
                <span>Enseñar</span>
              </button>

              <button
                type="button"
                onClick={() => setShowKeyModal(true)}
                className="btn btn-secondary"
                style={{
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.75rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  borderRadius: 'var(--radius-sm)'
                }}
                title="Configurar Google Gemini API Key"
              >
                <Key size={13} color="#a855f7" />
                <span>{isLiveConnected ? 'API Key Conectada' : 'Configurar API'}</span>
              </button>
            </div>
          </div>

          {/* Sugerencias rápidas desde Memoria Evolutiva */}
          {suggestions.length > 0 && (
            <div style={{ padding: '0.5rem 1rem', borderBottom: '1px solid var(--border-color)', backgroundColor: 'rgba(0,0,0,0.14)', display: 'flex', gap: '0.4rem', overflowX: 'auto', flexWrap: 'nowrap' }}>
              {suggestions.slice(0, 4).map((s, sIdx) => (
                <button
                  key={sIdx}
                  type="button"
                  disabled={isChatLoading}
                  onClick={() => sendChatQuery(s)}
                  style={{
                    whiteSpace: 'nowrap',
                    fontSize: '0.72rem',
                    padding: '0.25rem 0.6rem',
                    borderRadius: '999px',
                    border: '1px solid rgba(168, 85, 247, 0.3)',
                    backgroundColor: 'rgba(168, 85, 247, 0.08)',
                    color: '#e9d5ff',
                    cursor: 'pointer'
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Mensajes del Chat */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {chatMessages.map((msg, idx) => {
              const isAi = msg.sender === 'ai';
              return (
                <div 
                  key={idx} 
                  style={{ 
                    alignSelf: isAi ? 'flex-start' : 'flex-end',
                    maxWidth: isAi ? '92%' : '80%',
                    padding: '0.85rem 1rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: isAi ? 'rgba(255,255,255,0.03)' : 'rgba(59, 130, 246, 0.25)',
                    border: isAi ? '1px solid var(--border-color)' : '1px solid rgba(59, 130, 246, 0.4)',
                    fontSize: '0.84rem',
                    lineHeight: '1.5',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.2)'
                  }}
                >
                  {isAi && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.75rem', color: '#c084fc', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                        <Bot size={13} />
                        Copiloto Mecánico
                      </span>
                      {msg.isRefusal ? (
                        <span style={{ fontSize: '0.65rem', color: '#f59e0b', backgroundColor: 'rgba(245, 158, 11, 0.15)', padding: '0.15rem 0.4rem', borderRadius: '4px', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                          ⚠️ Filtro de Dominio
                        </span>
                      ) : msg.isLiveFleet ? (
                        <span style={{ fontSize: '0.65rem', color: '#34d399', backgroundColor: 'rgba(16, 185, 129, 0.15)', padding: '0.15rem 0.4rem', borderRadius: '4px', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                          📊 Flota en Vivo (BD)
                        </span>
                      ) : msg.isLearnedMemory ? (
                        <span style={{ fontSize: '0.65rem', color: '#34d399', backgroundColor: 'rgba(16, 185, 129, 0.15)', padding: '0.15rem 0.4rem', borderRadius: '4px', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                          🧠 Memoria Aprendida ({msg.usos || 1}x)
                        </span>
                      ) : msg.isGeminiLive ? (
                        <span style={{ fontSize: '0.65rem', color: '#38bdf8', backgroundColor: 'rgba(56, 189, 248, 0.15)', padding: '0.15rem 0.4rem', borderRadius: '4px', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
                          ✨ Gemini Flash Live {msg.autoLearned ? '· 🧠 Autoaprendido' : ''}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.65rem', color: '#a78bfa', backgroundColor: 'rgba(167, 139, 250, 0.12)', padding: '0.15rem 0.4rem', borderRadius: '4px', border: '1px solid rgba(167, 139, 250, 0.25)' }}>
                          🌐 Base Foros & TSB
                        </span>
                      )}
                    </div>
                  )}

                  <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {msg.text}
                  </div>

                  {isAi && idx > 0 && !msg.isRefusal && (msg.conocimientoId || msg.canLearn) && (
                    <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.6rem', paddingTop: '0.45rem', borderTop: '1px solid rgba(255,255,255,0.06)', flexWrap: 'wrap', alignItems: 'center' }}>
                      {msg.conocimientoId && (
                        <>
                          <button
                            type="button"
                            disabled={!!msg.voted}
                            onClick={() => handleVoteMessage(idx, msg.conocimientoId, true)}
                            style={{
                              fontSize: '0.7rem',
                              padding: '0.2rem 0.5rem',
                              borderRadius: '4px',
                              border: '1px solid rgba(16, 185, 129, 0.35)',
                              backgroundColor: msg.voted === 'up' ? 'rgba(16, 185, 129, 0.25)' : 'transparent',
                              color: '#6ee7b7',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              cursor: msg.voted ? 'default' : 'pointer'
                            }}
                          >
                            <ThumbsUp size={11} />
                            <span>Útil</span>
                          </button>
                          <button
                            type="button"
                            disabled={!!msg.voted}
                            onClick={() => handleVoteMessage(idx, msg.conocimientoId, false)}
                            style={{
                              fontSize: '0.7rem',
                              padding: '0.2rem 0.5rem',
                              borderRadius: '4px',
                              border: '1px solid rgba(239, 68, 68, 0.35)',
                              backgroundColor: msg.voted === 'down' ? 'rgba(239, 68, 68, 0.25)' : 'transparent',
                              color: '#fca5a5',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              cursor: msg.voted ? 'default' : 'pointer'
                            }}
                          >
                            <ThumbsDown size={11} />
                            <span>Mejorar</span>
                          </button>
                        </>
                      )}
                      {msg.canLearn && (
                        <button
                          type="button"
                          onClick={() => handleQuickLearnMessage(idx, msg)}
                          style={{
                            fontSize: '0.7rem',
                            padding: '0.2rem 0.55rem',
                            borderRadius: '4px',
                            border: '1px solid rgba(56, 189, 248, 0.4)',
                            backgroundColor: 'rgba(56, 189, 248, 0.1)',
                            color: '#7dd3fc',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            cursor: 'pointer'
                          }}
                        >
                          <BookmarkPlus size={12} />
                          <span>Guardar en memoria de flota</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Spinner de Carga de IA */}
            {isChatLoading && (
              <div 
                style={{ 
                  alignSelf: 'flex-start',
                  maxWidth: '85%',
                  padding: '0.75rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'rgba(168, 85, 247, 0.08)',
                  border: '1px solid rgba(168, 85, 247, 0.25)',
                  fontSize: '0.82rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  color: 'var(--text-secondary)'
                }}
              >
                <div style={{ width: '16px', height: '16px', border: '2px solid rgba(168, 85, 247, 0.3)', borderTopColor: '#c084fc', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                <span>Consultando foros mecánicos, TSBs y especificaciones técnicas de la marca...</span>
              </div>
            )}
          </div>

          {/* Formulario Input Chat */}
          <form onSubmit={handleSendChat} style={{ padding: '0.75rem 1rem', borderTop: '1px solid var(--border-color)', display: 'flex', gap: '0.5rem', backgroundColor: 'rgba(0,0,0,0.2)' }}>
            <input
              type="text"
              className="form-input"
              placeholder={`Pregunta sobre ruidos, frenos, motor o mantención de tu ${activeVehicle ? activeVehicle.marca : 'vehículo'}...`}
              value={inputChat}
              onChange={(e) => setInputChat(e.target.value)}
              disabled={isChatLoading}
              style={{ margin: 0, fontSize: '0.85rem' }}
            />
            <button 
              type="submit" 
              className="btn btn-primary" 
              disabled={isChatLoading || !inputChat.trim()}
              style={{ padding: '0.5rem 0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      </div>

      {/* Resultado del Diagnóstico Predictivo (Informe Técnico de IA) */}
      {diagnosticResult && (
        <div className="glass-card" style={{ border: '2px solid rgba(168, 85, 247, 0.4)', boxShadow: '0 0 25px rgba(168, 85, 247, 0.15)', marginBottom: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                <span className={`badge ${diagnosticResult.severidad === 'CRITICA' ? 'badge-danger' : diagnosticResult.severidad === 'MODERADA' ? 'badge-warning' : 'badge-success'}`}>
                  Nivel de Severidad: {diagnosticResult.severidad}
                </span>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Evaluado con odómetro a {diagnosticResult.odometro.toLocaleString()} km
                </span>
              </div>
              <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#ffffff' }}>
                {diagnosticResult.fallaProbable}
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.25rem' }}>
                Vehículo: <strong>{diagnosticResult.vehiculo}</strong>
              </p>
            </div>

            <button
              className="btn btn-primary"
              onClick={() => navigate(`/mantenimientos?vehiculoId=${selectedVehicleId}`)}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Wrench size={16} />
              <span>Crear Orden de Mantención Preventiva</span>
            </button>
          </div>

          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: '1.6', marginBottom: '1.5rem', backgroundColor: 'rgba(255,255,255,0.02)', padding: '1rem', borderRadius: 'var(--radius-md)' }}>
            {diagnosticResult.explicacion}
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
            {/* Presupuesto Estimado */}
            <div style={{ padding: '1rem', backgroundColor: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#10b981', marginBottom: '0.25rem' }}>
                COSTO ESTIMADO TALLER (CLP)
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#ffffff' }}>
                {diagnosticResult.costoEstimadoCLP}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                Incluye repuestos OEM + mano de obra
              </div>
            </div>

            {/* Ahorro Preventivo */}
            <div style={{ padding: '1rem', backgroundColor: 'rgba(59, 130, 246, 0.05)', border: '1px solid rgba(59, 130, 246, 0.2)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#60a5fa', marginBottom: '0.25rem' }}>
                AHORRO ESTIMADO POR PREVENCIÓN
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#60a5fa' }}>
                {diagnosticResult.ahorroPreventivoCLP}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                Al evitar avería mayor o remolque en ruta
              </div>
            </div>
          </div>

          {/* Acciones para el mecánico */}
          <div className="form-grid-2" style={{ gap: '1.5rem' }}>
            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <ShieldCheck size={16} color="#10b981" />
                Plan de Acción Recomendado para el Taller Mecánico:
              </h4>
              <ul style={{ paddingLeft: '1.25rem', margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {diagnosticResult.accionesTaller.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>

            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Wrench size={16} color="var(--primary)" />
                Repuestos o Servicios Sugeridos:
              </h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {diagnosticResult.piezasSugeridas.map((p, i) => (
                  <span key={i} className="badge" style={{ backgroundColor: 'rgba(255,255,255,0.06)', padding: '0.35rem 0.65rem' }}>
                    {p}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Configuración de API Key (Google Gemini) */}
      {showKeyModal && (
        <div 
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem'
          }}
          onClick={() => setShowKeyModal(false)}
        >
          <div 
            className="glass-card"
            style={{
              maxWidth: '520px',
              width: '100%',
              backgroundColor: '#111827',
              border: '1px solid rgba(168, 85, 247, 0.4)',
              boxShadow: '0 20px 50px rgba(0,0,0,0.8), 0 0 30px rgba(168, 85, 247, 0.2)',
              borderRadius: 'var(--radius-lg)',
              padding: '1.75rem'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: 'rgba(168, 85, 247, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Key size={18} color="#c084fc" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>Configuración de Copiloto IA</h3>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Google Gemini 1.5 Flash + Guardrails de Mecánica</span>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setShowKeyModal(false)}
                className="btn btn-secondary"
                style={{ padding: '0.35rem 0.5rem', borderRadius: '50%' }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: '1.5', display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.25rem' }}>
              <div style={{ padding: '0.75rem', borderRadius: 'var(--radius-md)', backgroundColor: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.25)' }}>
                <strong style={{ color: '#60a5fa', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                  <ShieldCheck size={14} /> 3 Reglas Inquebrantables del Copiloto:
                </strong>
                <ol style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                  <li><strong>Solo Mecánica:</strong> Rechaza cualquier tema ajeno a mecánica o flota.</li>
                  <li><strong>Asociado a la Marca:</strong> Diagnóstico específico al vehículo seleccionado.</li>
                  <li><strong>Evidencia Empírica:</strong> Cita foros especializados, TSBs y costos en $ CLP.</li>
                </ol>
              </div>

              <p style={{ margin: 0 }}>
                Puedes usar el <strong>Motor Empírico Local</strong> sin costo ni API Key, o ingresar una clave gratuita de <strong>Google Gemini</strong> para razonamiento generativo avanzado en tiempo real:
              </p>
            </div>

            <form onSubmit={handleSaveApiKey} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Gemini API Key (Google AI Studio)</span>
                  <a 
                    href="https://aistudio.google.com/app/apikey" 
                    target="_blank" 
                    rel="noreferrer"
                    style={{ color: '#a855f7', textDecoration: 'none', fontWeight: 600, fontSize: '0.75rem' }}
                  >
                    Obtener API Key gratuita ↗
                  </a>
                </label>
                <input
                  type="password"
                  className="form-input"
                  placeholder="AIzaSy..."
                  value={geminiKeyInput}
                  onChange={(e) => setGeminiKeyInput(e.target.value)}
                  style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem' }}>
                {geminiKeyInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setGeminiKeyInput('');
                      saveGeminiApiKey('');
                      setIsLiveConnected(false);
                      setShowKeyModal(false);
                      setToast({ message: 'Clave removida. Usando motor empírico local.', type: 'info' });
                    }}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.8rem', padding: '0.5rem 0.85rem', color: '#ef4444' }}
                  >
                    Borrar Clave
                  </button>
                )}
                <div style={{ display: 'flex', gap: '0.5rem', marginLeft: 'auto' }}>
                  <button
                    type="button"
                    onClick={() => setShowKeyModal(false)}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.8rem', padding: '0.5rem 0.85rem' }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    style={{
                      fontSize: '0.8rem',
                      padding: '0.5rem 1rem',
                      background: 'linear-gradient(135deg, #9333ea, #3b82f6)',
                      border: 'none',
                      fontWeight: 700
                    }}
                  >
                    Guardar Configuración
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {showTeachModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div className="glass-card" style={{ maxWidth: '520px', width: '100%', padding: '1.5rem', border: '1px solid rgba(16, 185, 129, 0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.1rem', color: '#34d399' }}>
                <GraduationCap size={20} />
                <span>Enseñar al Copiloto (Autoaprendizaje)</span>
              </h3>
              <button type="button" onClick={() => setShowTeachModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitTeach} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Pregunta o síntoma frecuente *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Ej: Ruido metálico en frío al encender Toyota Hilux 2.8"
                  value={teachForm.pregunta}
                  onChange={(e) => setTeachForm(prev => ({ ...prev, pregunta: e.target.value }))}
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                <div>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Vehículo (opcional)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Ej: Toyota Hilux"
                    value={teachForm.marcaModelo}
                    onChange={(e) => setTeachForm(prev => ({ ...prev, marcaModelo: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: '0.8rem' }}>Palabras clave (opcional)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="hilux,tensor,frio,correa"
                    value={teachForm.palabrasClave}
                    onChange={(e) => setTeachForm(prev => ({ ...prev, palabrasClave: e.target.value }))}
                  />
                </div>
              </div>

              <div>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>Solución verificada en taller *</label>
                <textarea
                  className="form-input"
                  rows={4}
                  placeholder="Describe la causa raíz real, el repuesto exacto o la recomendación para que el Copiloto la recuerde siempre..."
                  value={teachForm.respuesta}
                  onChange={(e) => setTeachForm(prev => ({ ...prev, respuesta: e.target.value }))}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
                <button type="button" onClick={() => setShowTeachModal(false)} className="btn btn-secondary" style={{ fontSize: '0.82rem' }}>
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingTeach}
                  className="btn btn-primary"
                  style={{ fontSize: '0.82rem', background: 'linear-gradient(135deg, #059669, #0284c7)', border: 'none', fontWeight: 700 }}
                >
                  {savingTeach ? 'Guardando...' : 'Guardar en Memoria de Flota'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <style>{`
        .copiloto-main-grid {
          grid-template-columns: 1.4fr 1fr;
        }

        @media (max-width: 900px) {
          .copiloto-main-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
};

export default CopilotoIA;

