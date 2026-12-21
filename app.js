// ==========================================
// CONFIGURAZIONE E DATI DI ESEMPIO
// ==========================================
const GAS_WEBAPP_URL = 'https://script.google.com/macros/s/AKfycbzSlyPTAzLWSVrEGn6a-nmxnDER8HVJmQ52iN4oupWmAkP3jvk0yxXxLdJnqua0Xr8NxQ/exec';
const STORAGE_KEY = 'cantierevoce_reports_v1';
const CANTIERI_STORAGE_KEY = 'cantierevoce_cantieri_v1';
const MASTER_PIN = '0000';

const DEFAULT_CANTIERI = [
    'Scuola Media Ovada',
    'Capannone Serravalle',
    'Via Roma 12 - Genova',
    'Piazza Garibaldi - Alessandria'
];

const DEFAULT_OPERAI = [
    { name: 'Marco Rossi', initials: 'MR', role: 'worker', color: 'bg-blue-100 text-blue-700', pin: '1111' },
    { name: 'Luca Bianchi', initials: 'LB', role: 'worker', color: 'bg-emerald-100 text-emerald-700', pin: '2222' },
    { name: 'Giuseppe Verdi', initials: 'GV', role: 'worker', color: 'bg-purple-100 text-purple-700', pin: '3333' },
    { name: 'Matteo Conti', initials: 'MC', role: 'worker', color: 'bg-amber-100 text-amber-800', pin: '4444' }
];

const getTodayISO = () => {
    const d = new Date();
    const offset = d.getTimezoneOffset();
    const local = new Date(d.getTime() - offset * 60 * 1000);
    return local.toISOString().split('T')[0];
};

const getYesterdayISO = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const offset = d.getTimezoneOffset();
    const local = new Date(d.getTime() - offset * 60 * 1000);
    return local.toISOString().split('T')[0];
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
        trascrizione_originale: 'Oggi alla Scuola Media di Ovada ho iniziato alle sette e mezza e finito alle sedici e mezza.'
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
        trascrizione_originale: 'Capannone Serravalle dalle 8 alle 17, posa guaina lato est.'
    }
];

let state = {
    role: null,
    currentUser: null,
    users: [...DEFAULT_OPERAI],
    masterPin: MASTER_PIN,
    reports: [],
    cantieri: [],
    isRecording: false,
    timerInterval: null,
    secondsElapsed: 0,
    recognition: null,
    currentTranscript: ''
};

// ==========================================
// INIZIALIZZAZIONE
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
    loadCantieri();
    loadReports();
    populateStaticUI();
    initSpeechRecognition();
    updateTodayLabel();
    await syncFromGoogleSheets();
});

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
            const parsed = JSON.parse(raw);
            state.reports = Array.isArray(parsed) ? parsed : [...INITIAL_REPORTS];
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

async function syncFromGoogleSheets() {
    if (!GAS_WEBAPP_URL || !GAS_WEBAPP_URL.startsWith('https://')) return;
    try {
        const res = await fetch(GAS_WEBAPP_URL, { method: 'GET', cache: 'no-store' });
        const data = await res.json();
        if (!data || data.status !== 'ok') return;

        if (Array.isArray(data.utenti) && data.utenti.length > 0) {
            const masterUser = data.utenti.find((u) => u.role === 'master');
            if (masterUser && masterUser.pin) {
                state.masterPin = String(masterUser.pin).padStart(4, '0');
            }
            const workers = data.utenti.filter((u) => u.role !== 'master');
            if (workers.length > 0) {
                state.users = workers;
            }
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
        if (state.role === 'worker') {
            renderWorkerHistory();
            updateWorkerTodayStatus();
        }
        showToast('Dati aggiornati da Google Sheets!', 'success');
    } catch (err) {
        console.warn('Sync Google Sheets non riuscito, uso dati locali:', err);
        showToast('Modalità offline (dati locali)', 'info');
    }
}

async function postToGoogleSheets(payload) {
    if (!GAS_WEBAPP_URL || !GAS_WEBAPP_URL.startsWith('https://')) return;
    try {
        await fetch(GAS_WEBAPP_URL, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload)
        });
    } catch (err) {
        console.warn('Invio POST Google Sheets fallito:', err);
    }
}

function resetDemoData() {
    state.users = [...DEFAULT_OPERAI];
    state.masterPin = MASTER_PIN;
    state.reports = [...INITIAL_REPORTS];
    state.cantieri = [...DEFAULT_CANTIERI];
    saveReportsToStorage();
    saveCantieriToStorage();
    populateStaticUI();
    showToast('Dati e cantieri di esempio ripristinati', 'info');
}

function updateTodayLabel() {
    const options = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
    document.getElementById('today-date-label').textContent = new Date().toLocaleDateString('it-IT', options);
}

// ==========================================
// UI STATICA E GESTIONE CANTIERI
// ==========================================
function populateStaticUI() {
    const loginList = document.getElementById('workers-login-list');
    loginList.innerHTML = state.users
        .map(
            (op) => `
        <button onclick="openPinModal('worker', '${escapeHtml(op.name)}')" class="w-full bg-white hover:bg-slate-50 active:scale-[0.99] transition p-3.5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div class="flex items-center gap-3 text-left">
                <div class="w-10 h-10 rounded-xl ${op.color || 'bg-blue-100 text-blue-700'} flex items-center justify-center font-bold text-sm">
                    ${escapeHtml(op.initials || op.name.slice(0, 2).toUpperCase())}
                </div>
                <div>
                    <div class="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                        <span>${escapeHtml(op.name)}</span>
                        <i class="fa-solid fa-lock text-[10px] text-slate-400"></i>
                    </div>
                    <div class="text-[11px] text-slate-500">Operaio • Protetto da PIN</div>
                </div>
            </div>
            <i class="fa-solid fa-chevron-right text-slate-300"></i>
        </button>
    `
        )
        .join('');

    const filterOperaio = document.getElementById('filter-operaio');
    const prevOp = filterOperaio.value;
    filterOperaio.innerHTML =
        `<option value="">Tutti gli operai</option>` +
        state.users.map((o) => `<option value="${escapeHtml(o.name)}">${escapeHtml(o.name)}</option>`).join('');
    if (state.users.some((o) => o.name === prevOp)) filterOperaio.value = prevOp;

    refreshCantieriUI();
}

function refreshCantieriUI() {
    const datalist = document.getElementById('cantieri-datalist');
    if (datalist) {
        datalist.innerHTML = state.cantieri.map((c) => `<option value="${escapeHtml(c)}"></option>`).join('');
    }

    const filterCantiere = document.getElementById('filter-cantiere');
    if (filterCantiere) {
        const prev = filterCantiere.value;
        const allSites = [...new Set([...state.cantieri, ...state.reports.map((r) => r.cantiere).filter(Boolean)])];
        filterCantiere.innerHTML =
            `<option value="">Tutti i cantieri</option>` +
            allSites.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        if (allSites.includes(prev)) filterCantiere.value = prev;
    }

    const badge = document.getElementById('cantieri-count-badge');
    if (badge) badge.textContent = state.cantieri.length;

    const listEl = document.getElementById('master-cantieri-list');
    if (listEl) {
        if (state.cantieri.length === 0) {
            listEl.innerHTML = `<p class="text-[11px] text-slate-400 italic">Nessun cantiere in elenco.</p>`;
        } else {
            listEl.innerHTML = state.cantieri
                .map(
                    (c, idx) => `
                <span class="inline-flex items-center gap-1.5 bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold pl-2.5 pr-1.5 py-1 rounded-full">
                    <span>${escapeHtml(c)}</span>
                    <button type="button" onclick="removeCantiere(${idx})" title="Rimuovi cantiere" class="w-4 h-4 rounded-full hover:bg-red-100 text-slate-400 hover:text-red-600 flex items-center justify-center transition">
                        <i class="fa-solid fa-xmark text-[10px]"></i>
                    </button>
                </span>
            `
                )
                .join('');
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

async function addCantiere() {
    const input = document.getElementById('new-cantiere-input');
    const name = input.value.trim();
    if (!name) {
        showToast('Inserisci il nome del cantiere', 'warning');
        return;
    }
    if (state.cantieri.some((c) => c.toLowerCase() === name.toLowerCase())) {
        showToast('Questo cantiere è già presente', 'warning');
        return;
    }
    state.cantieri.push(name);
    saveCantieriToStorage();
    input.value = '';
    refreshCantieriUI();
    await postToGoogleSheets({ action: 'add_cantiere', name });
    showToast(`Cantiere "${name}" aggiunto!`, 'success');
}

async function removeCantiere(index) {
    const removed = state.cantieri.splice(index, 1)[0];
    saveCantieriToStorage();
    refreshCantieriUI();
    await postToGoogleSheets({ action: 'remove_cantiere', name: removed });
    showToast(`Cantiere "${removed}" rimosso`, 'info');
}

// ==========================================
// GESTIONE PIN DI ACCESSO
// ==========================================
let pinState = { role: null, name: null, expectedPin: '', entered: '' };

function openPinModal(role, name) {
    let expected = state.masterPin || MASTER_PIN;
    if (role === 'worker') {
        const op = state.users.find((o) => o.name === name);
        expected = op ? String(op.pin).padStart(4, '0') : '1111';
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
    const dots = document.querySelectorAll('#pin-dots .pin-dot');
    dots.forEach((dot, idx) => {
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
// NAVIGAZIONE & LOGIN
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
    stopRecordingIfActive(false);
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
        stopRecordingIfActive(false);
        document.getElementById('view-worker-record').classList.add('hidden');
        document.getElementById('view-worker-history').classList.remove('hidden');
        tabHistory.className = 'flex flex-col items-center gap-1 py-1 px-4 text-amber-600 font-bold transition';
        tabRecord.className = 'flex flex-col items-center gap-1 py-1 px-4 text-slate-400 font-medium transition';
        renderWorkerHistory();
    }
}

function updateWorkerTodayStatus() {
    const today = getTodayISO();
    const hasToday = state.reports.some((r) => r.operaio === state.currentUser && r.data === today);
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
// REGISTRAZIONE VOCALE (ANTI-RIPETIZIONE)
// ==========================================
function dedupeAdjacentPhrases(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';

    const words = clean.split(' ');
    const outWords = [];
    for (const w of words) {
        const prev = outWords[outWords.length - 1];
        if (!prev || prev.toLowerCase() !== w.toLowerCase()) {
            outWords.push(w);
        }
    }

    for (let len = 8; len >= 2; len--) {
        let i = 0;
        while (i + len * 2 <= outWords.length) {
            const first = outWords.slice(i, i + len).join(' ').toLowerCase();
            const second = outWords.slice(i + len, i + len * 2).join(' ').toLowerCase();
            if (first === second) {
                outWords.splice(i + len, len);
            } else {
                i++;
            }
        }
    }

    return outWords.join(' ').trim();
}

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

    recognition.onresult = (event) => {
        const lastIdx = event.results.length - 1;
        const rawLast = event.results[lastIdx]?.[0]?.transcript || '';

        let finalCommitted = '';
        for (let i = 0; i < lastIdx; i++) {
            if (event.results[i].isFinal) {
                const seg = (event.results[i][0]?.transcript || '').trim();
                if (seg && !rawLast.toLowerCase().includes(seg.toLowerCase())) {
                    finalCommitted += seg + ' ';
                }
            }
        }

        const cleaned = dedupeAdjacentPhrases(`${finalCommitted} ${rawLast}`.trim());
        state.currentTranscript = cleaned;
        document.getElementById('live-transcript-text').textContent = cleaned || 'In ascolto...';
    };

    recognition.onerror = (event) => {
        if (event.error === 'not-allowed') {
            showToast('Permesso microfono negato. Usa la simulazione.', 'error');
            stopRecordingIfActive(false);
        }
    };

    state.recognition = recognition;
}

function toggleRecording() {
    if (state.isRecording) {
        stopRecordingIfActive(true);
    } else {
        startRecording();
    }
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
    clearInterval(state.timerInterval);
    state.timerInterval = setInterval(() => {
        state.secondsElapsed++;
        updateTimerDisplay();
    }, 1000);

    if (state.recognition) {
        try {
            state.recognition.start();
        } catch (e) {
            console.warn('Speech start error:', e);
        }
    }
}

function stopRecordingIfActive(openConfirm = false) {
    if (!state.isRecording) return;
    state.isRecording = false;
    clearInterval(state.timerInterval);

    if (state.recognition) {
        try {
            state.recognition.stop();
        } catch (e) {}
    }

    const btn = document.getElementById('btn-record');
    btn.classList.add('bg-amber-500', 'hover:bg-amber-600', 'border-amber-200', 'text-slate-900');
    btn.classList.remove('bg-red-500', 'hover:bg-red-600', 'border-red-200', 'text-white', 'recording-pulse');
    document.getElementById('record-icon').className = 'fa-solid fa-microphone text-4xl mb-1';
    document.getElementById('record-label').textContent = 'Registra';
    document.getElementById('wave-container').classList.add('hidden');
    document.getElementById('wave-container').classList.remove('flex');

    if (openConfirm) {
        if (state.currentTranscript.length > 3) {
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
        'Oggi sono arrivato in via Roma 12 alle 08:00 e ho finito alle 16:30. Ho posato il cartongesso sulla parete nord.',
        'Ciao, oggi alla scuola media di Ovada ho iniziato alle 07:30 e finito alle 16:00. Sistemato i battiscopa.',
        'Capannone Serravalle dalle 08:30 alle 17:00. Completato il montaggio dei pannelli laterali.'
    ];
    const text = samples[Math.floor(Math.random() * samples.length)];
    document.getElementById('live-transcript-box').classList.remove('hidden');
    document.getElementById('live-transcript-text').textContent = text;
    showToast('Vocale di esempio simulato!', 'info');
    processTranscriptAndShowForm(text);
}

// ==========================================
// PARSING E SALVATAGGIO REPORT
// ==========================================
function capitalizeSiteName(str) {
    return str
        .trim()
        .replace(/\s+/g, ' ')
        .split(' ')
        .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ''))
        .join(' ');
}

function extractCantiereFromText(text) {
    const lower = text.toLowerCase();
    for (const site of state.cantieri) {
        const siteLower = site.toLowerCase();
        if (lower.includes(siteLower)) return { value: site, isNew: false };
    }
    const match = text.match(/(?:cantiere|in\s+via|presso|a|al|alla)\s+([a-zàèéìòù0-9\s'-]{3,40}?)(?=\s+(?:dalle|alle|ho|finito|iniziato)|[,.]|$)/i);
    if (match && match[1]) {
        return { value: capitalizeSiteName(match[1]), isNew: true };
    }
    return { value: '', isNew: false };
}

function checkNewCantiereHint() {
    const input = document.getElementById('form-cantiere');
    const hint = document.getElementById('new-cantiere-hint');
    if (!input || !hint) return;
    const val = input.value.trim();
    if (!val) return hint.classList.add('hidden');
    const inList = state.cantieri.some((c) => c.toLowerCase() === val.toLowerCase());
    hint.classList.toggle('hidden', inList);
}

function parseVoiceText(text) {
    const siteResult = extractCantiereFromText(text);
    const timeMatches = [...text.matchAll(/\b([0-2]?\d)[:.]([0-5]\d)\b/g)].map(
        (m) => `${m[1].padStart(2, '0')}:${m[2]}`
    );
    return {
        data: getTodayISO(),
        ora_inizio: timeMatches[0] || '08:00',
        ora_fine: timeMatches[1] || '16:30',
        cantiere: siteResult.value,
        lavori_svolti: text,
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
    const diff = eh * 60 + em - (sh * 60 + sm);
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

async function saveReport(event) {
    event.preventDefault();
    const start = document.getElementById('form-inizio').value;
    const end = document.getElementById('form-fine').value;
    const hours = calculateHours(start, end);

    if (hours <= 0) {
        showToast("L'orario di fine deve essere successivo all'inizio!", 'error');
        return;
    }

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
    refreshCantieriUI();
    await postToGoogleSheets({ action: 'add_report', report: newReport });

    cancelConfirm();
    updateWorkerTodayStatus();
    showToast('Rapporto salvato con successo!', 'success');
}

// ==========================================
// RENDER STORICO OPERAIO & MASTER
// ==========================================
function renderWorkerHistory() {
    const list = state.reports.filter((r) => r.operaio === state.currentUser);
    document.getElementById('worker-history-count').textContent = list.length;
    const container = document.getElementById('worker-reports-list');

    if (list.length === 0) {
        container.innerHTML = `<div class="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-300 text-xs text-slate-400">Nessun rapporto ancora.</div>`;
        return;
    }

    container.innerHTML = list
        .map(
            (r) => `
        <div class="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-2">
            <div class="flex items-start justify-between">
                <div>
                    <span class="text-[11px] font-bold text-slate-400 uppercase">${formatDateIT(r.data)}</span>
                    <h4 class="font-bold text-sm text-slate-900">${escapeHtml(r.cantiere)}</h4>
                </div>
                <span class="bg-emerald-100 text-emerald-800 text-xs font-extrabold px-2.5 py-1 rounded-lg">${Number(r.ore_totali || 0).toFixed(1)} h</span>
            </div>
            <p class="text-xs font-semibold text-slate-600"><i class="fa-regular fa-clock text-amber-500 mr-1"></i> ${r.ora_inizio} - ${r.ora_fine}</p>
            <p class="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100">${escapeHtml(r.lavori_svolti)}</p>
        </div>
    `
        )
        .join('');
}

function getFilteredMasterReports() {
    const fOp = document.getElementById('filter-operaio').value;
    const fData = document.getElementById('filter-data').value;
    const fCant = document.getElementById('filter-cantiere').value;

    return state.reports.filter((r) => {
        if (fOp && r.operaio !== fOp) return false;
        if (fData && r.data !== fData) return false;
        if (fCant && r.cantiere !== fCant) return false;
        return true;
    });
}

function clearMasterFilters() {
    document.getElementById('filter-operaio').value = '';
    document.getElementById('filter-data').value = '';
    document.getElementById('filter-cantiere').value = '';
    renderMasterView();
}

function renderMasterView() {
    const list = getFilteredMasterReports();
    const totalHours = list.reduce((sum, r) => sum + Number(r.ore_totali || 0), 0);
    const uniqueWorkers = new Set(list.map((r) => r.operaio)).size;

    document.getElementById('kpi-count').textContent = list.length;
    document.getElementById('kpi-hours').textContent = totalHours.toFixed(1);
    document.getElementById('kpi-workers').textContent = uniqueWorkers;

    const container = document.getElementById('master-reports-list');
    if (list.length === 0) {
        container.innerHTML = `<div class="text-center py-10 bg-white rounded-2xl border border-dashed border-slate-300 text-xs text-slate-500">Nessun report trovato.</div>`;
        return;
    }

    container.innerHTML = list
        .map(
            (r) => `
        <div class="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-2.5">
            <div class="flex items-start justify-between gap-2">
                <div>
                    <div class="flex items-center gap-2">
                        <span class="font-extrabold text-sm text-slate-900">${escapeHtml(r.operaio)}</span>
                        <span class="text-[10px] font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">${formatDateIT(r.data)}</span>
                    </div>
                    <p class="text-xs font-semibold text-amber-700 mt-0.5"><i class="fa-solid fa-location-dot mr-1"></i> ${escapeHtml(r.cantiere)}</p>
                </div>
                <div class="text-right shrink-0">
                    <span class="inline-block bg-slate-900 text-amber-400 font-extrabold text-xs px-2.5 py-1 rounded-lg">${Number(r.ore_totali || 0).toFixed(1)} h</span>
                    <p class="text-[10px] font-semibold text-slate-400 mt-0.5">${r.ora_inizio} - ${r.ora_fine}</p>
                </div>
            </div>
            <p class="text-xs text-slate-700 leading-relaxed">${escapeHtml(r.lavori_svolti)}</p>
            <div class="pt-1 border-t border-slate-100">
                <button onclick="toggleTranscript('${r.id}')" class="text-[11px] font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1.5">
                    <i class="fa-solid fa-quote-left text-amber-500"></i>
                    <span>Trascrizione vocale</span>
                    <i id="chev-${r.id}" class="fa-solid fa-chevron-down text-[10px] transition-transform"></i>
                </button>
                <div id="trans-${r.id}" class="hidden mt-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-[11px] text-slate-600 italic">"${escapeHtml(r.trascrizione_originale || '')}"</div>
            </div>
        </div>
    `
        )
        .join('');
}

function toggleTranscript(id) {
    const box = document.getElementById(`trans-${id}`);
    const chev = document.getElementById(`chev-${id}`);
    box.classList.toggle('hidden');
    chev.classList.toggle('rotate-180');
}

// ==========================================
// EXPORT CSV & UTILITY
// ==========================================
function exportCSV() {
    const list = getFilteredMasterReports();
    if (list.length === 0) {
        showToast('Nessun dato da esportare', 'warning');
        return;
    }

    const headers = ['Data', 'Operaio', 'Ora Inizio', 'Ora Fine', 'Ore Totali', 'Cantiere', 'Lavori Svolti', 'Trascrizione Originale'];
    const rows = list.map((r) =>
        [
            r.data,
            `"${String(r.operaio || '').replace(/"/g, '""')}"`,
            r.ora_inizio,
            r.ora_fine,
            String(r.ore_totali || 0).replace('.', ','),
            `"${String(r.cantiere || '').replace(/"/g, '""')}"`,
            `"${String(r.lavori_svolti || '').replace(/"/g, '""')}"`,
            `"${String(r.trascrizione_originale || '').replace(/"/g, '""')}"`
        ].join(';')
    );

    const blob = new Blob(['\uFEFF' + [headers.join(';'), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `report_cantiere_${getTodayISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('File CSV scaricato!', 'success');
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function formatDateIT(isoDate) {
    if (!isoDate) return '';
    const parts = String(isoDate).split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : isoDate;
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const colors = {
        success: 'bg-emerald-600 text-white',
        error: 'bg-red-600 text-white',
        warning: 'bg-amber-500 text-slate-900',
        info: 'bg-slate-800 text-white'
    };
    const toast = document.createElement('div');
    toast.className = `${colors[type] || colors.info} px-4 py-3 rounded-xl shadow-lg text-xs font-bold flex items-center gap-2 transition-all duration-300 opacity-0 -translate-y-2`;
    toast.textContent = message;
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.remove('opacity-0', '-translate-y-2'));
    setTimeout(() => {
        toast.classList.add('opacity-0', '-translate-y-2');
        setTimeout(() => toast.remove(), 300);
    }, 2800);
}