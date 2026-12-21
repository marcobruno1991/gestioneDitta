// ==========================================
// CONFIGURAZIONE E DATI DI ESEMPIO
// ==========================================
const STORAGE_KEY = 'cantierevoce_reports_v1';
const CANTIERI_STORAGE_KEY = 'cantierevoce_cantieri_v1';
const MASTER_PIN = '0000';

// >>> INCOLLA QUI L'URL DELLA TUA APP WEB DI GOOGLE APPS SCRIPT <<<
const GAS_WEBAPP_URL = 'https://script.google.com/macros/s/AKfycbzSlyPTAzLWSVrEGn6a-nmxnDER8HVJmQ52iN4oupWmAkP3jvk0yxXxLdJnqua0Xr8NxQ/exec';

const DEFAULT_CANTIERI = [
    "Scuola Media Ovada",
    "Capannone Serravalle",
    "Via Roma 12 - Genova",
    "Piazza Garibaldi - Alessandria"
];

const OPERAI = [
    { name: "Marco Rossi", initials: "MR", color: "bg-blue-100 text-blue-700", pin: "1111" },
    { name: "Luca Bianchi", initials: "LB", color: "bg-emerald-100 text-emerald-700", pin: "2222" },
    { name: "Giuseppe Verdi", initials: "GV", color: "bg-purple-100 text-purple-700", pin: "3333" },
    { name: "Matteo Conti", initials: "MC", color: "bg-amber-100 text-amber-800", pin: "4444" }
];

const getTodayISO = () => {
    const d = new Date();
    const offset = d.getTimezoneOffset();
    return new Date(d.getTime() - (offset * 60 * 1000)).toISOString().split('T')[0];
};

const getYesterdayISO = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const offset = d.getTimezoneOffset();
    return new Date(d.getTime() - (offset * 60 * 1000)).toISOString().split('T')[0];
};

const INITIAL_REPORTS = [
    {
        id: 'rep-101',
        data: getTodayISO(),
        operaio: 'Marco Rossi',
        ora_inizio: '07:30',
        ora_fine: '16:30',
        ore_totali: 9.0,
        cantiere: 'Scuola Media Ovada',
        lavori_svolti: 'Demolizione tramezzi primo piano e carico macerie nel cassone.',
        trascrizione_originale: 'Oggi alla Scuola Media di Ovada ho iniziato alle sette e mezza e finito alle sedici e mezza. Ho demolito i tramezzi al primo piano e caricato le macerie.'
    },
    {
        id: 'rep-102',
        data: getTodayISO(),
        operaio: 'Luca Bianchi',
        ora_inizio: '08:00',
        ora_fine: '17:00',
        ore_totali: 9.0,
        cantiere: 'Capannone Serravalle',
        lavori_svolti: 'Posa guaina bituminosa copertura lato est e sigillatura lucernari.',
        trascrizione_originale: 'Ciao, sono al capannone a Serravalle. Entrato alle 8, uscito alle 17. Fatto la posa della guaina lato est e sigillato i lucernari.'
    },
    {
        id: 'rep-103',
        data: getYesterdayISO(),
        operaio: 'Giuseppe Verdi',
        ora_inizio: '08:00',
        ora_fine: '16:00',
        ore_totali: 8.0,
        cantiere: 'Via Roma 12 - Genova',
        lavori_svolti: 'Rasatura pareti soggiorno e preparazione fondi per tinteggiatura.',
        trascrizione_originale: 'Ieri in via Roma 12 dalle otto alle quattro. Rasatura delle pareti del soggiorno e preparazione dei fondi.'
    },
    {
        id: 'rep-104',
        data: getYesterdayISO(),
        operaio: 'Matteo Conti',
        ora_inizio: '07:30',
        ora_fine: '15:30',
        ore_totali: 8.0,
        cantiere: 'Piazza Garibaldi - Alessandria',
        lavori_svolti: 'Montaggio ponteggio facciata principale e posizionamento rete antipolvere.',
        trascrizione_originale: 'Alessandria piazza Garibaldi, dalle sette e mezza alle tre e mezza. Montato il ponteggio sulla facciata e messo la rete.'
    }
];

let state = {
    role: null,
    currentUser: null,
    reports: [],
    cantieri: [],
    utenti: [...OPERAI],
    isRecording: false,
    timerInterval: null,
    secondsElapsed: 0,
    recognition: null,
    currentTranscript: ''
};

let pinState = {
    role: null,
    name: null,
    expectedPin: '',
    entered: ''
};

// ==========================================
// INIZIALIZZAZIONE
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    loadCantieri();
    loadReports();
    populateStaticUI();
    initSpeechRecognition();
    updateTodayLabel();
    // Se hai configurato l'URL di Google Sheets, sincronizza all'avvio
    if (GAS_WEBAPP_URL) syncFromGoogleSheets();
});

async function syncFromGoogleSheets() {
    try {
        showToast('Sincronizzazione con Google Sheets...', 'info');
        const res = await fetch(GAS_WEBAPP_URL);
        const data = await res.json();
        if (data.status === 'ok') {
            if (Array.isArray(data.utenti) && data.utenti.length > 0) {
                state.utenti = data.utenti;
            }
            if (Array.isArray(data.cantieri) && data.cantieri.length > 0) {
                state.cantieri = data.cantieri;
                saveCantieriToStorage();
            }
            if (Array.isArray(data.reports)) {
                state.reports = data.reports;
                saveReportsToStorage();
            }
            populateStaticUI();
            if (state.role === 'master') renderMasterView();
            if (state.role === 'worker') renderWorkerHistory();
            showToast('Dati aggiornati da Google Sheets!', 'success');
        }
    } catch (e) {
        console.warn('Offline o errore Google Sheets:', e);
        showToast('Modalità offline: usati i dati locali', 'warning');
    }
}

function loadCantieri() {
    const raw = localStorage.getItem(CANTIERI_STORAGE_KEY);
    if (raw) {
        try {
            const parsed = JSON.parse(raw);
            state.cantieri = Array.isArray(parsed) && parsed.length > 0 ? parsed : [...DEFAULT_CANTIERI];
        } catch (e) {
            state.cantieri = [...DEFAULT_CANTIERI];
        }
    } else {
        state.cantieri = [...DEFAULT_CANTIERI];
        saveCantieriToStorage();
    }
}

function saveCantieriToStorage() {
    localStorage.setItem(CANTIERI_STORAGE_KEY, JSON.stringify(state.cantieri));
}

function loadReports() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
        try {
            state.reports = JSON.parse(raw);
        } catch (e) {
            state.reports = [...INITIAL_REPORTS];
        }
    } else {
        state.reports = [...INITIAL_REPORTS];
        saveReportsToStorage();
    }
}

function saveReportsToStorage() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.reports));
}

function resetDemoData() {
    state.reports = [...INITIAL_REPORTS];
    state.cantieri = [...DEFAULT_CANTIERI];
    saveReportsToStorage();
    saveCantieriToStorage();
    refreshCantieriUI();
    showToast('Dati e cantieri di esempio ripristinati', 'info');
}

function updateTodayLabel() {
    const options = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
    document.getElementById('today-date-label').textContent = new Date().toLocaleDateString('it-IT', options);
}

// ==========================================
// GESTIONE CANTIERI
// ==========================================
function refreshCantieriUI() {
    const datalist = document.getElementById('cantieri-datalist');
    if (datalist) {
        datalist.innerHTML = state.cantieri.map(c => `<option value="${c}"></option>`).join('');
    }

    const filterCantiere = document.getElementById('filter-cantiere');
    if (filterCantiere) {
        const prev = filterCantiere.value;
        const allSites = [...new Set([...state.cantieri, ...state.reports.map(r => r.cantiere).filter(Boolean)])];
        filterCantiere.innerHTML = `<option value="">Tutti i cantieri</option>` + allSites.map(c => `<option value="${c}">${c}</option>`).join('');
        if (allSites.includes(prev)) filterCantiere.value = prev;
    }

    const badge = document.getElementById('cantieri-count-badge');
    if (badge) badge.textContent = state.cantieri.length;

    const listEl = document.getElementById('master-cantieri-list');
    if (listEl) {
        if (state.cantieri.length === 0) {
            listEl.innerHTML = `<p class="text-[11px] text-slate-400 italic">Nessun cantiere in elenco. Aggiungine uno qui sopra.</p>`;
        } else {
            listEl.innerHTML = state.cantieri.map((c, idx) => `
                <span class="inline-flex items-center gap-1.5 bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold pl-2.5 pr-1.5 py-1 rounded-full">
                    <span>${c}</span>
                    <button type="button" onclick="removeCantiere(${idx})" title="Rimuovi cantiere" class="w-4 h-4 rounded-full hover:bg-red-100 text-slate-400 hover:text-red-600 flex items-center justify-center transition">
                        <i class="fa-solid fa-xmark text-[10px]"></i>
                    </button>
                </span>
            `).join('');
        }
    }

    checkNewCantiereHint();
}

function toggleCantieriPanel() {
    const body = document.getElementById('cantieri-panel-body');
    const chev = document.getElementById('cantieri-panel-chev');
    body.classList.toggle('hidden');
    chev.classList.toggle('rotate-180');
}

function addCantiere() {
    const input = document.getElementById('new-cantiere-input');
    const name = input.value.trim();
    if (!name) return showToast('Inserisci il nome del cantiere o del paese', 'warning');
    if (state.cantieri.some(c => c.toLowerCase() === name.toLowerCase())) {
        return showToast('Questo cantiere è già presente in elenco', 'warning');
    }
    state.cantieri.push(name);
    saveCantieriToStorage();
    input.value = '';
    refreshCantieriUI();
    if (GAS_WEBAPP_URL) {
        fetch(GAS_WEBAPP_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'add_cantiere', name })
        }).catch(() => {});
    }
    showToast(`Cantiere "${name}" aggiunto!`, 'success');
}

function removeCantiere(index) {
    const removed = state.cantieri.splice(index, 1)[0];
    saveCantieriToStorage();
    refreshCantieriUI();
    if (GAS_WEBAPP_URL) {
        fetch(GAS_WEBAPP_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'remove_cantiere', name: removed })
        }).catch(() => {});
    }
    showToast(`Cantiere "${removed}" rimosso`, 'info');
}

function populateStaticUI() {
    const workers = state.utenti.filter(u => u.role !== 'master');
    const loginList = document.getElementById('workers-login-list');
    loginList.innerHTML = workers.map(op => `
        <button onclick="openPinModal('worker', '${op.name}')" class="w-full bg-white hover:bg-slate-50 active:scale-[0.99] transition p-3.5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div class="flex items-center gap-3 text-left">
                <div class="w-10 h-10 rounded-xl ${op.color} flex items-center justify-center font-bold text-sm">
                    ${op.initials}
                </div>
                <div>
                    <div class="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                        <span>${op.name}</span>
                        <i class="fa-solid fa-lock text-[10px] text-slate-400"></i>
                    </div>
                    <div class="text-[11px] text-slate-500">Operaio • Protetto da PIN</div>
                </div>
            </div>
            <i class="fa-solid fa-chevron-right text-slate-300"></i>
        </button>
    `).join('');

    const filterOperaio = document.getElementById('filter-operaio');
    filterOperaio.innerHTML = `<option value="">Tutti gli operai</option>` + workers.map(o => `<option value="${o.name}">${o.name}</option>`).join('');
    refreshCantieriUI();
}

// ==========================================
// GESTIONE PIN DI ACCESSO
// ==========================================
function openPinModal(role, name) {
    let expected = MASTER_PIN;
    if (role === 'master') {
        const master = state.utenti.find(u => u.role === 'master');
        if (master && master.pin) expected = master.pin;
    } else if (role === 'worker') {
        const op = state.utenti.find(o => o.name === name);
        expected = op ? op.pin : '1234';
    }
    pinState = { role, name, expectedPin: expected, entered: '' };
    document.getElementById('pin-modal-name').textContent = name;
    document.getElementById('pin-hint-code').textContent = expected;
    document.getElementById('pin-error-msg').classList.add('hidden');
    updatePinDots();
    document.getElementById('pin-modal').classList.remove('hidden');
}

function closePinModal() {
    document.getElementById('pin-modal').classList.add('hidden');
    pinState.entered = '';
}

function updatePinDots() {
    document.querySelectorAll('#pin-dots .pin-dot').forEach((dot, idx) => {
        if (idx < pinState.entered.length) {
            dot.classList.remove('bg-transparent', 'border-slate-300');
            dot.classList.add('bg-amber-500', 'border-amber-500', 'scale-110');
        } else {
            dot.classList.add('bg-transparent', 'border-slate-300');
            dot.classList.remove('bg-amber-500', 'border-amber-500', 'scale-110');
        }
    });
}

function pinPress(digit) {
    if (pinState.entered.length >= 4) return;
    document.getElementById('pin-error-msg').classList.add('hidden');
    pinState.entered += digit;
    updatePinDots();

    if (pinState.entered.length === 4) {
        setTimeout(() => {
            if (pinState.entered === pinState.expectedPin) {
                const { role, name } = pinState;
                closePinModal();
                loginAs(role, name);
            } else {
                document.getElementById('pin-error-msg').classList.remove('hidden');
                pinState.entered = '';
                updatePinDots();
            }
        }, 120);
    }
}

function pinBackspace() {
    if (pinState.entered.length === 0) return;
    pinState.entered = pinState.entered.slice(0, -1);
    updatePinDots();
}

function pinClear() {
    pinState.entered = '';
    document.getElementById('pin-error-msg').classList.add('hidden');
    updatePinDots();
}

// ==========================================
// NAVIGAZIONE
// ==========================================
function loginAs(role, name) {
    state.role = role;
    state.currentUser = name;
    document.getElementById('view-login').classList.add('hidden');
    document.getElementById('btn-logout').classList.remove('hidden');
    document.getElementById('header-subtitle').textContent = name;

    if (role === 'master') {
        document.getElementById('worker-bottom-nav').classList.add('hidden');
        document.getElementById('view-worker-record').classList.add('hidden');
        document.getElementById('view-worker-history').classList.add('hidden');
        document.getElementById('view-master').classList.remove('hidden');
        renderMasterView();
    } else {
        document.getElementById('view-master').classList.add('hidden');
        document.getElementById('worker-bottom-nav').classList.remove('hidden');
        switchWorkerTab('record');
        updateWorkerTodayStatus();
    }
}

function appLogout() {
    stopRecordingIfActive();
    state.role = null;
    state.currentUser = null;
    document.getElementById('view-master').classList.add('hidden');
    document.getElementById('view-worker-record').classList.add('hidden');
    document.getElementById('view-worker-history').classList.add('hidden');
    document.getElementById('worker-bottom-nav').classList.add('hidden');
    document.getElementById('btn-logout').classList.add('hidden');
    document.getElementById('view-login').classList.remove('hidden');
    document.getElementById('header-subtitle').textContent = 'Seleziona profilo';
    cancelConfirm();
}

function switchWorkerTab(tab) {
    const tabRecord = document.getElementById('nav-tab-record');
    const tabHistory = document.getElementById('nav-tab-history');

    if (tab === 'record') {
        document.getElementById('view-worker-record').classList.remove('hidden');
        document.getElementById('view-worker-history').classList.add('hidden');
        tabRecord.className = 'flex flex-col items-center gap-1 py-1 px-4 text-amber-600 font-bold transition';
        tabHistory.className = 'flex flex-col items-center gap-1 py-1 px-4 text-slate-400 font-medium transition';
    } else {
        stopRecordingIfActive();
        document.getElementById('view-worker-record').classList.add('hidden');
        document.getElementById('view-worker-history').classList.remove('hidden');
        tabHistory.className = 'flex flex-col items-center gap-1 py-1 px-4 text-amber-600 font-bold transition';
        tabRecord.className = 'flex flex-col items-center gap-1 py-1 px-4 text-slate-400 font-medium transition';
        renderWorkerHistory();
    }
}

function updateWorkerTodayStatus() {
    const today = getTodayISO();
    const hasToday = state.reports.some(r => r.operaio === state.currentUser && r.data === today);
    const el = document.getElementById('worker-today-status');
    if (hasToday) {
        el.className = 'inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-full mt-0.5';
        el.innerHTML = '<i class="fa-solid fa-circle-check"></i> Inviato';
    } else {
        el.className = 'inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-full mt-0.5';
        el.innerHTML = '<i class="fa-solid fa-clock"></i> Da fare';
    }
}

// ==========================================
// REGISTRAZIONE VOCALE
// ==========================================
function initSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        document.getElementById('speech-support-warning').classList.remove('hidden');
        return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'it-IT';
    recognition.continuous = false;
    recognition.interimResults = true;

    let finalSegments = [];
    let lastInterim = '';

    const collapseRepeatedPhrases = (input) => {
        const clean = input.replace(/\s+/g, ' ').trim();
        if (!clean) return '';

        // Rimuove ripetizioni consecutive di parole identiche ("Oggi Oggi" -> "Oggi")
        const words = clean.split(' ');
        const dedupWords = [];
        for (const w of words) {
            if (dedupWords.length === 0 || dedupWords[dedupWords.length - 1].toLowerCase() !== w.toLowerCase()) {
                dedupWords.push(w);
            }
        }

        // Rimuove prefissi/frasi ripetute che si sovrappongono ("ho lavorato dalle ho lavorato dalle 8:00")
        let result = dedupWords.join(' ');
        const tokens = result.split(' ');
        const out = [];
        for (let i = 0; i < tokens.length; i++) {
            out.push(tokens[i]);
            // Se la finestra appena aggiunta ripete esattamente la precedente di 2..6 parole, la taglia
            for (let len = 6; len >= 2; len--) {
                if (out.length >= len * 2) {
                    const prev = out.slice(out.length - len * 2, out.length - len).join(' ').toLowerCase();
                    const curr = out.slice(out.length - len).join(' ').toLowerCase();
                    if (prev === curr) {
                        out.splice(out.length - len, len);
                        break;
                    }
                }
            }
        }
        return out.join(' ').trim();
    };

    recognition.onstart = () => {
        finalSegments = [];
        lastInterim = '';
    };

    recognition.onresult = (event) => {
        let interimCandidate = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            const text = (res[0] && res[0].transcript ? res[0].transcript : '').trim();
            if (!text) continue;

            if (res.isFinal) {
                const prev = finalSegments[finalSegments.length - 1] || '';
                const textLower = text.toLowerCase();
                const prevLower = prev.toLowerCase();

                // Se il nuovo segmento finale è una versione estesa del precedente, sostituisce l'ultimo
                if (prev && textLower.startsWith(prevLower)) {
                    finalSegments[finalSegments.length - 1] = text;
                } else if (!prev || !prevLower.endsWith(textLower)) {
                    finalSegments.push(text);
                }
                lastInterim = '';
            } else {
                interimCandidate = text;
            }
        }

        const baseFinal = finalSegments.join(' ').trim();
        let combined = baseFinal;

        if (interimCandidate) {
            const baseLower = baseFinal.toLowerCase();
            const interLower = interimCandidate.toLowerCase();
            if (baseFinal && interLower.startsWith(baseLower)) {
                // Su Android Chrome interim spesso contiene già tutto il finale
                combined = interimCandidate;
            } else if (!baseFinal || !baseLower.endsWith(interLower)) {
                combined = (baseFinal + ' ' + interimCandidate).trim();
            }
            lastInterim = interimCandidate;
        } else if (lastInterim && !baseFinal) {
            combined = lastInterim;
        }

        state.currentTranscript = collapseRepeatedPhrases(combined);
        document.getElementById('live-transcript-text').textContent = state.currentTranscript || 'In ascolto...';
    };

    recognition.onerror = (event) => {
        if (event.error === 'not-allowed') {
            showToast('Permesso microfono negato. Usa il pulsante di simulazione.', 'error');
            stopRecordingIfActive();
        }
    };

    state.recognition = recognition;
}

function toggleRecording() {
    if (state.isRecording) stopRecordingIfActive(true);
    else startRecording();
}

function startRecording() {
    state.currentTranscript = '';
    state.secondsElapsed = 0;
    state.isRecording = true;

    const btn = document.getElementById('btn-record');
    btn.classList.remove('bg-amber-500', 'hover:bg-amber-600', 'border-amber-200', 'text-slate-900');
    btn.classList.add('bg-red-500', 'hover:bg-red-600', 'border-red-200', 'text-white', 'recording-pulse');
    document.getElementById('record-icon').className = 'fa-solid fa-stop text-4xl mb-1';
    document.getElementById('record-label').textContent = 'Stop';
    document.getElementById('wave-container').classList.remove('hidden');
    document.getElementById('wave-container').classList.add('flex');
    document.getElementById('live-transcript-box').classList.remove('hidden');
    document.getElementById('live-transcript-text').textContent = 'In ascolto... parla pure';
    document.getElementById('confirm-card').classList.add('hidden');

    updateTimerDisplay();
    state.timerInterval = setInterval(() => {
        state.secondsElapsed++;
        updateTimerDisplay();
    }, 1000);

    if (state.recognition) {
        try { state.recognition.start(); } catch (e) {}
    }
}

function stopRecordingIfActive(openConfirm = false) {
    if (!state.isRecording) return;
    state.isRecording = false;
    clearInterval(state.timerInterval);

    if (state.recognition) {
        try { state.recognition.stop(); } catch (e) {}
    }

    const btn = document.getElementById('btn-record');
    btn.classList.add('bg-amber-500', 'hover:bg-amber-600', 'border-amber-200', 'text-slate-900');
    btn.classList.remove('bg-red-500', 'hover:bg-red-600', 'border-red-200', 'text-white', 'recording-pulse');
    document.getElementById('record-icon').className = 'fa-solid fa-microphone text-4xl mb-1';
    document.getElementById('record-label').textContent = 'Registra';
    document.getElementById('wave-container').classList.add('hidden');
    document.getElementById('wave-container').classList.remove('flex');

    if (openConfirm) {
        if (state.currentTranscript.length > 5) {
            processTranscriptAndShowForm(state.currentTranscript);
        } else {
            showToast('Nessuna voce rilevata. Riprova o usa la simulazione.', 'warning');
        }
    }
}

function updateTimerDisplay() {
    const m = String(Math.floor(state.secondsElapsed / 60)).padStart(2, '0');
    const s = String(state.secondsElapsed % 60).padStart(2, '0');
    document.getElementById('record-timer').textContent = `${m}:${s}`;
}

function simulateVoiceReport() {
    stopRecordingIfActive(false);
    const samples = [
        "Oggi sono arrivato in via Roma 12 alle otto e ho finito alle sedici e trenta. Ho posato il cartongesso sulla parete nord e dato la prima mano di stucco.",
        "Ciao, oggi alla scuola media di Ovada ho iniziato alle 07:30 e finito alle 16:00. Sistemato i battiscopa nel corridoio e pulito l'area lavoro.",
        "Capannone Serravalle dalle 8 e mezza alle 17. Completato il montaggio dei pannelli laterali e verificato i fissaggi.",
        "Oggi sono stato a Novi Ligure dalle 08:00 alle 16:30. Ho iniziato la tinteggiatura del vano scale."
    ];
    const text = samples[Math.floor(Math.random() * samples.length)];
    document.getElementById('live-transcript-box').classList.remove('hidden');
    document.getElementById('live-transcript-text').textContent = text;
    showToast('Vocale di esempio simulato!', 'info');
    processTranscriptAndShowForm(text);
}

// ==========================================
// PARSING TESTO VOCALE
// ==========================================
function capitalizeSiteName(str) {
    return str.trim().replace(/\s+/g, ' ').split(' ')
        .map(w => w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : '')
        .join(' ');
}

function extractCantiereFromText(text) {
    const lower = text.toLowerCase();
    for (const site of state.cantieri) {
        const siteLower = site.toLowerCase();
        if (lower.includes(siteLower)) return { value: site, isNew: false };
        const tokens = siteLower.split(/[\s,\-]+/).filter(t => t.length >= 4 && !['via', 'piazza', 'corso', 'viale', 'cantiere', 'scuola', 'media'].includes(t));
        if (tokens.some(t => lower.includes(t))) return { value: site, isNew: false };
    }

    const patterns = [
        /(?:cantiere\s+(?:di|a|in|del|della|dei|degli|sul|sulla)?\s*)([a-zàèéìòù0-9\s']+?)(?=\s+(?:dalle|alle|ho|abbiamo|per|e|con|il|lo|la|fino|iniziato|finito|entrato|uscito)|[,.]|$)/i,
        /(?:sono\s+stato\s+(?:a|in|al|alla)|lavorato\s+(?:a|in|al|alla)|andato\s+(?:a|in|al|alla)|presso|in\s+via)\s+([a-zàèéìòù0-9\s']+?)(?=\s+(?:dalle|alle|ho|abbiamo|per|e|con|fino|iniziato|finito|entrato|uscito)|[,.]|$)/i
    ];
    for (const regex of patterns) {
        const match = text.match(regex);
        if (match && match[1]) {
            let candidate = match[1].trim();
            if (match[0].toLowerCase().startsWith('in via') && !candidate.toLowerCase().startsWith('via')) {
                candidate = 'Via ' + candidate;
            }
            if (candidate.length >= 2 && candidate.length <= 45) {
                return { value: capitalizeSiteName(candidate), isNew: true };
            }
        }
    }
    return { value: '', isNew: false };
}

function checkNewCantiereHint() {
    const input = document.getElementById('form-cantiere');
    const hint = document.getElementById('new-cantiere-hint');
    if (!input || !hint) return;
    const val = input.value.trim();
    if (!val) return hint.classList.add('hidden');
    const inList = state.cantieri.some(c => c.toLowerCase() === val.toLowerCase());
    hint.classList.toggle('hidden', inList);
}

function parseVoiceText(text) {
    const lower = text.toLowerCase();
    const siteResult = extractCantiereFromText(text);

    const normalized = lower
        .replace(/\bsette e mezza\b/g, '07:30')
        .replace(/\botto e mezza\b/g, '08:30')
        .replace(/\bnove e mezza\b/g, '09:30')
        .replace(/\bsedici e trenta\b/g, '16:30')
        .replace(/\bsedici e mezza\b/g, '16:30')
        .replace(/\bdiciassette e mezza\b/g, '17:30')
        .replace(/\bquattro e mezza\b/g, '16:30')
        .replace(/\bsette\b/g, '07:00')
        .replace(/\botto\b/g, '08:00')
        .replace(/\bnove\b/g, '09:00')
        .replace(/\bsedici\b/g, '16:00')
        .replace(/\bdiciassette\b/g, '17:00')
        .replace(/\bquattro\b/g, '16:00')
        .replace(/\bcinque\b/g, '17:00')
        .replace(/\b8 e mezza\b/g, '08:30');

    const foundTimes = [...normalized.matchAll(/\b([0-2]?\d)[:.]([0-5]\d)\b/g)]
        .map(m => `${m[1].padStart(2, '0')}:${m[2]}`);

    let oraInizio = foundTimes[0] || '08:00';
    let oraFine = foundTimes[1] || '16:30';

    if (foundTimes.length < 2) {
        const singleHours = [...normalized.matchAll(/\balle\s+(\d{1,2})\b/g)]
            .map(m => `${m[1].padStart(2, '0')}:00`);
        if (singleHours[0]) oraInizio = singleHours[0];
        if (singleHours[1]) oraFine = singleHours[1];
    }

    let lavori = text;
    const splitDot = text.split('.');
    if (splitDot.length > 1 && splitDot[1].trim().length > 5) {
        lavori = splitDot.slice(1).join('. ').trim();
    }

    return {
        data: getTodayISO(),
        ora_inizio: oraInizio,
        ora_fine: oraFine,
        cantiere: siteResult.value,
        lavori_svolti: lavori,
        trascrizione_originale: text
    };
}

function processTranscriptAndShowForm(text) {
    const parsed = parseVoiceText(text);
    document.getElementById('form-data').value = parsed.data;
    document.getElementById('form-inizio').value = parsed.ora_inizio;
    document.getElementById('form-fine').value = parsed.ora_fine;
    document.getElementById('form-cantiere').value = parsed.cantiere;
    document.getElementById('form-lavori').value = parsed.lavori_svolti;
    document.getElementById('form-trascrizione').textContent = `"${parsed.trascrizione_originale}"`;

    checkNewCantiereHint();
    updateCalculatedHours();
    document.getElementById('confirm-card').classList.remove('hidden');
    document.getElementById('confirm-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function calculateHours(startStr, endStr) {
    if (!startStr || !endStr) return 0;
    const [sh, sm] = startStr.split(':').map(Number);
    const [eh, em] = endStr.split(':').map(Number);
    const diff = (eh * 60 + em) - (sh * 60 + sm);
    return diff > 0 ? Math.round((diff / 60) * 10) / 10 : 0;
}

function updateCalculatedHours() {
    const h = calculateHours(document.getElementById('form-inizio').value, document.getElementById('form-fine').value);
    document.getElementById('calc-hours-badge').textContent = `${h.toFixed(1)} h`;
}

function cancelConfirm() {
    document.getElementById('confirm-card').classList.add('hidden');
    document.getElementById('live-transcript-box').classList.add('hidden');
    document.getElementById('record-timer').textContent = '00:00';
}

function saveReport(event) {
    event.preventDefault();
    const start = document.getElementById('form-inizio').value;
    const end = document.getElementById('form-fine').value;
    const hours = calculateHours(start, end);
    if (hours <= 0) return showToast("L'orario di fine deve essere successivo all'inizio!", 'error');

    const newReport = {
        id: 'rep-' + Date.now(),
        data: document.getElementById('form-data').value,
        operaio: state.currentUser,
        ora_inizio: start,
        ora_fine: end,
        ore_totali: hours,
        cantiere: document.getElementById('form-cantiere').value.trim(),
        lavori_svolti: document.getElementById('form-lavori').value.trim(),
        trascrizione_originale: document.getElementById('form-trascrizione').textContent.replace(/^"|"$/g, '')
    };

    state.reports.unshift(newReport);
    saveReportsToStorage();
    if (GAS_WEBAPP_URL) {
        fetch(GAS_WEBAPP_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'add_report', report: newReport })
        }).catch(() => {
            showToast('Salvato sul telefono (verrà sincronizzato online)', 'warning');
        });
    }
    refreshCantieriUI();
    cancelConfirm();
    updateWorkerTodayStatus();
    showToast('Rapporto salvato con successo!', 'success');
}

// ==========================================
// RENDERING STORICO & MASTER
// ==========================================
function renderWorkerHistory() {
    const list = state.reports.filter(r => r.operaio === state.currentUser);
    document.getElementById('worker-history-count').textContent = list.length;
    const container = document.getElementById('worker-reports-list');
    if (list.length === 0) {
        container.innerHTML = `<div class="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-300"><i class="fa-solid fa-folder-open text-3xl text-slate-300 mb-2"></i><p class="text-sm font-semibold text-slate-500">Nessun rapporto ancora</p><p class="text-xs text-slate-400">Vai su "Registra" per inviare il primo vocale.</p></div>`;
        return;
    }
    container.innerHTML = list.map(r => `
        <div class="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-2">
            <div class="flex items-start justify-between">
                <div>
                    <span class="text-[11px] font-bold text-slate-400 uppercase">${formatDateIT(r.data)}</span>
                    <h4 class="font-bold text-sm text-slate-900">${r.cantiere}</h4>
                </div>
                <span class="bg-emerald-100 text-emerald-800 text-xs font-extrabold px-2.5 py-1 rounded-lg">${r.ore_totali.toFixed(1)} h</span>
            </div>
            <p class="text-xs font-semibold text-slate-600"><i class="fa-regular fa-clock text-amber-500 mr-1"></i> ${r.ora_inizio} - ${r.ora_fine}</p>
            <p class="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100 leading-relaxed">${r.lavori_svolti}</p>
        </div>
    `).join('');
}

function getFilteredMasterReports() {
    const fOp = document.getElementById('filter-operaio').value;
    const fData = document.getElementById('filter-data').value;
    const fCant = document.getElementById('filter-cantiere').value;
    return state.reports.filter(r => (!fOp || r.operaio === fOp) && (!fData || r.data === fData) && (!fCant || r.cantiere === fCant));
}

function clearMasterFilters() {
    document.getElementById('filter-operaio').value = '';
    document.getElementById('filter-data').value = '';
    document.getElementById('filter-cantiere').value = '';
    renderMasterView();
}

function renderMasterView() {
    const list = getFilteredMasterReports();
    document.getElementById('kpi-count').textContent = list.length;
    document.getElementById('kpi-hours').textContent = list.reduce((sum, r) => sum + Number(r.ore_totali || 0), 0).toFixed(1);
    document.getElementById('kpi-workers').textContent = new Set(list.map(r => r.operaio)).size;

    const container = document.getElementById('master-reports-list');
    if (list.length === 0) {
        container.innerHTML = `<div class="text-center py-10 bg-white rounded-2xl border border-dashed border-slate-300"><p class="text-sm font-semibold text-slate-500">Nessun report trovato con questi filtri</p></div>`;
        return;
    }

    container.innerHTML = list.map(r => `
        <div class="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-2.5">
            <div class="flex items-start justify-between gap-2">
                <div>
                    <div class="flex items-center gap-2">
                        <span class="font-extrabold text-sm text-slate-900">${r.operaio}</span>
                        <span class="text-[10px] font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">${formatDateIT(r.data)}</span>
                    </div>
                    <p class="text-xs font-semibold text-amber-700 mt-0.5"><i class="fa-solid fa-location-dot mr-1"></i> ${r.cantiere}</p>
                </div>
                <div class="text-right shrink-0">
                    <span class="inline-block bg-slate-900 text-amber-400 font-extrabold text-xs px-2.5 py-1 rounded-lg">${r.ore_totali.toFixed(1)} h</span>
                    <p class="text-[10px] font-semibold text-slate-400 mt-0.5">${r.ora_inizio} - ${r.ora_fine}</p>
                </div>
            </div>
            <p class="text-xs text-slate-700 leading-relaxed">${r.lavori_svolti}</p>
            <div class="pt-1 border-t border-slate-100">
                <button onclick="toggleTranscript('${r.id}')" class="text-[11px] font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1.5">
                    <i class="fa-solid fa-quote-left text-amber-500"></i>
                    <span>Trascrizione vocale</span>
                    <i id="chev-${r.id}" class="fa-solid fa-chevron-down text-[10px] transition-transform"></i>
                </button>
                <div id="trans-${r.id}" class="hidden mt-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-[11px] text-slate-600 italic">"${r.trascrizione_originale}"</div>
            </div>
        </div>
    `).join('');
}

function toggleTranscript(id) {
    document.getElementById(`trans-${id}`).classList.toggle('hidden');
    document.getElementById(`chev-${id}`).classList.toggle('rotate-180');
}

// ==========================================
// EXPORT CSV & UTILITY
// ==========================================
function exportCSV() {
    const list = getFilteredMasterReports();
    if (list.length === 0) return showToast('Nessun dato da esportare', 'warning');

    const headers = ['Data', 'Operaio', 'Ora Inizio', 'Ora Fine', 'Ore Totali', 'Cantiere', 'Lavori Svolti', 'Trascrizione Originale'];
    const rows = list.map(r => [
        r.data,
        `"${r.operaio.replace(/"/g, '""')}"`,
        r.ora_inizio,
        r.ora_fine,
        String(r.ore_totali).replace('.', ','),
        `"${r.cantiere.replace(/"/g, '""')}"`,
        `"${r.lavori_svolti.replace(/"/g, '""')}"`,
        `"${(r.trascrizione_originale || '').replace(/"/g, '""')}"`
    ].join(';'));

    const blob = new Blob(['\uFEFF' + [headers.join(';'), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `report_cantiere_${getTodayISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('File CSV scaricato per Excel!', 'success');
}

function formatDateIT(isoDate) {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const colors = { success: 'bg-emerald-600 text-white', error: 'bg-red-600 text-white', warning: 'bg-amber-500 text-slate-900', info: 'bg-slate-800 text-white' };
    const icons = { success: 'fa-circle-check', error: 'fa-circle-xmark', warning: 'fa-triangle-exclamation', info: 'fa-circle-info' };
    const toast = document.createElement('div');
    toast.className = `${colors[type]} px-4 py-3 rounded-xl shadow-lg text-xs font-bold flex items-center gap-2 transition-all duration-300 opacity-0 -translate-y-2`;
    toast.innerHTML = `<i class="fa-solid ${icons[type]} text-sm"></i><span>${message}</span>`;
    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.remove('opacity-0', '-translate-y-2'));
    setTimeout(() => {
        toast.classList.add('opacity-0', '-translate-y-2');
        setTimeout(() => toast.remove(), 300);
    }, 2800);
}