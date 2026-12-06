        let levelDb = []; 
        let currentLevel = 1;
        let actionTimeout = null; 

        let customConfig = {
            difficolta: 'facile',
            continenti: ['europa', 'asia', 'africa', 'americhe', 'oceania'],
            stati: true,
            capitali: true,
            bandiere: true,
            timer: false,
            maxCombo: 1,
            vite: 3
        };
	
	let configL6 = {
            bacino: 'sprint', 
            argomento: 'bandiere', 
            formato: 9 
        };
        
// Stato dell'audio
let suoniAttivi = true;

// Pre-carichiamo i suoni in memoria così non c'è lag quando si gioca
const EffettiSonori = {
    esatto: new Audio("suoni/esatto.wav"),
    errore: new Audio("suoni/errore.wav"),
    battito: new Audio("suoni/battito.wav"),
    sconfitta: new Audio("suoni/sconfitta.mp3"),
    vittoria: new Audio("suoni/vittoria.mp3"),
    ding: new Audio("suoni/ding.wav")
};

// Funzione per riprodurre un suono
function playSound(nomeSuono) {
    if (!suoniAttivi) return;
    
    // Riporta l'audio a zero. Utile se il giocatore risponde a raffica
    EffettiSonori[nomeSuono].currentTime = 0; 
    
    // Regolazione dinamica dei volumi
    if (nomeSuono === "battito") {
        EffettiSonori[nomeSuono].volume = 0.10; // Abbassa il battito
    } else {
        EffettiSonori[nomeSuono].volume = 1.0; // Tutti gli altri suoni al 100%
    }
    
    // Il catch serve per evitare errori del browser se blocca l'autoplay
    EffettiSonori[nomeSuono].play().catch(err => console.log("Audio bloccato dal browser"));
}

function toggleSuoni() {
    suoniAttivi = !suoniAttivi;
    // Nessuna ricerca DOM. La UI viene aggiornata direttamente dal bottone in ui.js!
}

// === VARIABILI DI STATO E COLLEGAMENTI DOM (RECUPERATI) ===
const allColors = ['rosso','bianco','blu','nero','giallo','verde','arancione','azzurro','viola'];
const allLetters = 'ABCDEFGHILMNOPQRSTUVZ'.split('');

let vite = 3;
const maxVite = 5;
const NUM_OPZIONI = 3;
let esatte = 0;
let punteggio = 0;
let prossimoCuore = 750;
let erroriCommessi = []; 
let currentTurnData = null; 
let nazioniUsate = []; 

// --- NUOVE VARIABILI RECUPERO DEBITI E SCUDO CORRUZIONE ---
let debiti = [];
try {
    debiti = JSON.parse(localStorage.getItem('geoQuizDebiti')) || [];
} catch(e) {
    console.warn("Dati debiti corrotti, reset in corso...");
    localStorage.removeItem('geoQuizDebiti');
    debiti = [];
}

// --- MOTORE RECUPERO DEBITI ---
function gestisciDebito(esatto) {
    if (!currentTurnData) return;
    if (currentLevel >= 1 && currentLevel <= 5 && !esatto) { // <-- AGGIORNATO QUI
        let esistente = debiti.find(d => d.tdData.targetNode.sigla === currentTurnData.targetNode.sigla && d.tdData.format === currentTurnData.format);
        if (esistente) {
            esistente.progress = 0;
            esistente.sigleUsate = []; // Resetta la memoria locale
        } else {
            let clone = { ...currentTurnData };
            delete clone.buildQuestionText; 
            debiti.push({ tdData: clone, progress: 0, sigleUsate: [] }); // Inizializza memoria locale
            if (debiti.length > 50) debiti.shift(); 
        }
        localStorage.setItem('geoQuizDebiti', JSON.stringify(debiti));
    } else if (currentLevel === 8) {
        let deb = debiti[currentTurnData.debitoIndex];
        if (!deb) return;
        if (esatto) {
            deb.progress++;
            if (deb.progress >= 2) debiti.splice(currentTurnData.debitoIndex, 1);
        } else {
            deb.progress = 0; 
            deb.sigleUsate = []; 
            deb.rinviato = true; // RINVIA AL PROSSIMO RECUPERO DEBITI
        }
        localStorage.setItem('geoQuizDebiti', JSON.stringify(debiti));
    }
}

let currentStreak = 0;
let bestStreak = 0;
let currentStreakOneLife = 0;
let bestStreakOneLife = 0;
let fotofinishCount = 0;
let grazieRicevuteCount = 0;
let dejavuPenalties = 0;
let forcedMalusCount = 0;

let timerState = "stopped"; 
let readingTimeout = null;
let mainTimerInterval = null;
let activeTimeTotal = 0;
let activeTimeLeft = 0;
let comboInserted = [];

let nazioniDigitateCount = {};
let nazioniIgnorateCount = {};
let turnStartTime = 0;
let totalActiveTimeMs = 0;
let totalAnswersSubmitted = 0;

let endlessVittoriaSbloccata = false;

let debugGameLog = "";
let recentTargets = [];
let logQuestionCounter = 0;
let totalActiveTime = 0;

// --- GESTIONE PWA E TOUCH ---
window.addEventListener('popstate', function(event) {
    if (document.getElementById("game-over-screen").style.display === "flex") {
    } else if (document.getElementById("input-area").style.display === "flex") {
        let conf = confirm("Partita in corso! Vuoi davvero uscire? I progressi andranno persi.");
        if (conf) resetGame();
        else history.pushState(null, null, window.location.href);
    }
});

document.addEventListener('touchmove', function(e) {
    if (document.getElementById("start-screen").style.display === "flex") return; 
    // IL FIX: Spegne il blocco touch durante il Game Over per permettere lo scorrimento
    if (document.getElementById("game-over-screen").style.display === "flex") return; 
    if (e.target.closest('.db-table-container') || e.target.closest('#modal-body') || e.target.closest('#error-log') || e.target.closest('#top5-nations')) return;
    e.preventDefault();
}, { passive: false });

function findCountryByInput(inputStr, level, td = null) {
    let bestMatches = [];
    let globalMinDist = 999;
    let searchPool = globalDb;
    if (td !== null) {
        searchPool = (td.format === 4 || td.format === 7 || td.isComboInception) ? globalDb : getAnswerPool(level);
    }
    
    for (let country of searchPool) {
        let validNames = [country.nome.toLowerCase(), ...country.alias_paese];
        let validCapitals = country.capitale ? [country.capitale.toLowerCase(), ...country.alias_capitale] : [];
        
        let relevantDist = 999;
        for(let n of validNames) {
            if (isDoppelganger(inputStr, n)) continue;
            let d = levenshteinDistance(inputStr, n);
            if (d <= getLevenshteinTolerance(n, level)) {
                if (d < relevantDist) relevantDist = d;
            }
        }
        for(let c of validCapitals) {
            if (isDoppelganger(inputStr, c)) continue;
            let d = levenshteinDistance(inputStr, c);
            if (d <= getLevenshteinTolerance(c, level)) {
                if (d < relevantDist) relevantDist = d;
            }
        }
        
        if (relevantDist < globalMinDist) {
            globalMinDist = relevantDist;
            bestMatches = [country];
        } else if (relevantDist === globalMinDist && globalMinDist !== 999) {
            bestMatches.push(country);
        }
    }
    
if (bestMatches.length > 0) {
        if (bestMatches.length > 1 && td !== null) {
            let res = checkSingleAnswer(inputStr, td, level);
            if (res.isCorrect) {
                let contextualMatch = bestMatches.find(m => m.sigla === res.matchedCountry.sigla);
                if (contextualMatch) return contextualMatch;
            }
        }
        return bestMatches[0]; 
    }
    return null; 
}

        function toggleCustomOpt(opt) {
            customConfig[opt] = !customConfig[opt];
            let el = document.getElementById("opt-" + opt);
            if(customConfig[opt]) el.classList.add("selected");
            else el.classList.remove("selected");
        }
        function setCustomDiff(diff) {
            customConfig.difficolta = diff;
            ['facile', 'medio', 'difficile'].forEach(d => {
                document.getElementById("opt-diff-" + d).classList.toggle("selected", d === diff);
            });
        }
        function toggleCustomCont(cont) {
            let idx = customConfig.continenti.indexOf(cont);
            if(idx > -1) customConfig.continenti.splice(idx, 1);
            else customConfig.continenti.push(cont);
            let el = document.getElementById("opt-cont-" + cont);
            el.classList.toggle("selected");
        }
        function setCustomVite(val) {
            customConfig.vite = val;
            [1, 3, 5, 10].forEach(v => {
                document.getElementById("opt-vite-" + v).classList.toggle("selected", v === val);
            });
        }
        function setCustomTime(mode) {
            customConfig.timer = (mode === 'ghigliottina');
            document.getElementById("opt-relax").classList.toggle("selected", !customConfig.timer);
            document.getElementById("opt-ghigliottina").classList.toggle("selected", customConfig.timer);
        }
        function setCustomCombo(val) {
            customConfig.maxCombo = val;
            [1, 3, 5].forEach(v => {
                document.getElementById("opt-combo-" + v).classList.toggle("selected", v === val);
            });
        }

// ==========================================
// GESTIONE AUTO-SAVE (Partite in sospeso)
// ==========================================
function autoSaveGame() {
    // Non salva se siamo nel menu o nella schermata di Game Over
    if (document.getElementById("start-screen").style.display !== "none") return;
    if (document.getElementById("game-over-screen").style.display === "flex") return;
    
    let state = {
        currentLevel, vite, esatte, punteggio, prossimoCuore,
        currentStreak, bestStreak, fotofinishCount, grazieRicevuteCount,
        erroriCommessi, nazioniUsate, recentTargets, logQuestionCounter,
        totalActiveTimeMs, totalAnswersSubmitted, nazioniDigitateCount, nazioniIgnorateCount,
        customConfig, configL6, debugGameLog,
        levelDbSiglas: levelDb.map(n => n.sigla) // Salva l'esatto bacino filtrato!
    };
    localStorage.setItem('geoQuizAutoSave', JSON.stringify(state));
}

function clearAutoSave() {
    localStorage.removeItem('geoQuizAutoSave');
}

window.discardAutoSave = function() {
    clearAutoSave();
    closeModal();
};

window.resumeGame = function() {
    let saved = localStorage.getItem('geoQuizAutoSave');
    if (!saved) return;
    let state = JSON.parse(saved);

    // Iniezione dei dati in memoria
    currentLevel = state.currentLevel; vite = state.vite; esatte = state.esatte;
    punteggio = state.punteggio; prossimoCuore = state.prossimoCuore;
    currentStreak = state.currentStreak; bestStreak = state.bestStreak;
    fotofinishCount = state.fotofinishCount; grazieRicevuteCount = state.grazieRicevuteCount;
    erroriCommessi = state.erroriCommessi || []; nazioniUsate = state.nazioniUsate || [];
    recentTargets = state.recentTargets || []; logQuestionCounter = state.logQuestionCounter || 0;
    totalActiveTimeMs = state.totalActiveTimeMs || 0; totalAnswersSubmitted = state.totalAnswersSubmitted || 0;
    nazioniDigitateCount = state.nazioniDigitateCount || {}; nazioniIgnorateCount = state.nazioniIgnorateCount || {};
    if (state.customConfig) customConfig = state.customConfig;
    if (state.configL6) configL6 = state.configL6;
    
    debugGameLog = state.debugGameLog || "";
    debugGameLog += "\n[!] PARTITA SOSPESA E RIPRISTINATA\n\n";

    // Ricostruisce il bacino nazioni in modo millimetrico (vitale per il L6 Sprint)
    if (state.levelDbSiglas) levelDb = globalDb.filter(n => state.levelDbSiglas.includes(n.sigla));
    else levelDb = globalDb; 

    // Setup grafico UI
    document.body.style.overscrollBehavior = "none"; 
    document.getElementById("start-screen").style.display = "none";
    document.getElementById("custom-setup-screen").style.display = "none";
    document.getElementById("l6-setup-screen").style.display = "none";
    document.getElementById("header").style.display = "flex";
    document.getElementById("question").style.display = "block";
    document.getElementById("input-area").style.display = "flex";
    homeBtn.style.display = "block"; 
    
    history.pushState(null, null, window.location.href);

    if (currentLevel === 6) UI.aggiornaHeader(vite, customConfig.vite, maxVite, esatte, punteggio, currentLevel, levelDb.length);
    else aggiornaUI();
    
    closeModal();
    playTurn(); // Avvia un nuovo turno
};

window.checkAutoSave = function() {
    let saved = localStorage.getItem('geoQuizAutoSave');
    if (saved) {
        let state = JSON.parse(saved);
        let lvlName = state.currentLevel === 0 ? "0 (Cucciolo Spaesato)" :
                      state.currentLevel === 5 ? "5 (Personalizzata)" :
                      state.currentLevel === 6 ? "6 (Morte Improvvisa)" :
                      state.currentLevel === 7 ? "7 (Senza Mani)" :
                      state.currentLevel === 8 ? "🎯 Recupero Debiti" :
                      "Livello " + state.currentLevel;
        let vDisp = state.currentLevel === 8 ? "∞" : state.vite;
        let html = `
            <div style="text-align: center; color: #fff;">
                <p style="font-size: 15px; margin-bottom: 20px; line-height: 1.5;">Hai una partita in sospeso:<br><strong style="color:#ffd700; font-size:18px;">${lvlName}</strong><br><br>Punti: <strong style="color:#4caf50;">${state.punteggio}</strong> | Vite: <strong style="color:#f44336;">${vDisp} ❤️</strong></p>
                <div style="display: flex; gap: 10px; justify-content: center;">
                    <button onclick="resumeGame()" style="background: #4caf50; color: white; padding: 12px; border: none; border-radius: 4px; font-weight: bold; cursor: pointer; flex: 1;">▶️ RIPRENDI</button>
                    <button onclick="discardAutoSave()" style="background: #f44336; color: white; padding: 12px; border: none; border-radius: 4px; font-weight: bold; cursor: pointer; flex: 1;">🗑️ ABBANDONA</button>
                </div>
            </div>
        `;
        openModal("🔄 BENTORNATO!", html);
    }
};// ==========================================

        function startGame(lvl) {
            document.body.style.overscrollBehavior = "none"; 
            currentLevel = lvl;
            // Se è il Livello 7 Segreto, usa il bacino di Nazioni del Livello 2
            if (lvl === 7) {
                levelDb = globalDb.filter(n => n.livello <= 2);
            } else {
            levelDb = globalDb.filter(n => n.livello <= (lvl === 0 ? 2 : (lvl === 5 ? 3 : lvl))); 
            }

            vite = 3; 
            
            debugGameLog = "=== GEOQUIZ DEBUG LOG ===\nData: " + new Date().toLocaleString() + "\nLivello Giocato: " + currentLevel + "\n\n";
                        
            document.getElementById("start-screen").style.display = "none";
            document.getElementById("custom-setup-screen").style.display = "none";
            document.getElementById("header").style.display = "flex";
            document.getElementById("question").style.display = "block";
            document.getElementById("input-area").style.display = "flex";
            homeBtn.style.display = "block"; 
            
            history.pushState(null, null, window.location.href);

            aggiornaUI();
            playTurn();
        }

        function startCustomGame() {
            if(!customConfig.stati && !customConfig.capitali && !customConfig.bandiere) {
                alert("Seleziona almeno un argomento!");
                return;
            }
            if(customConfig.continenti.length === 0) {
                alert("Seleziona almeno un continente!");
                return;
            }

            document.body.style.overscrollBehavior = "none"; 
            currentLevel = 5;
            
            let diffLevel = 1;
            if (customConfig.difficolta === 'medio') diffLevel = 2;
            if (customConfig.difficolta === 'difficile') diffLevel = 3;
            
            levelDb = globalDb.filter(n => n.livello <= diffLevel);
            levelDb = levelDb.filter(c => {
                let cl = c.aree.join(" ").toLowerCase();
                let isAm = cl.includes('nord america') || cl.includes('sud america') || cl.includes('america centrale') || cl.includes('caraibi');
                let match = false;
                if(customConfig.continenti.includes('europa') && cl.includes('europa')) match = true;
                if(customConfig.continenti.includes('asia') && cl.includes('asia')) match = true;
                if(customConfig.continenti.includes('africa') && cl.includes('africa')) match = true;
                if(customConfig.continenti.includes('oceania') && cl.includes('oceania')) match = true;
                if(customConfig.continenti.includes('americhe') && isAm) match = true;
                return match;
            });

            if (levelDb.length === 0) {
                alert("Nessuna nazione trovata con questi filtri! Prova ad allargare il bacino o a cambiare continente.");
                return;
            }
            
            vite = customConfig.vite;
            
            debugGameLog = "=== GEOQUIZ DEBUG LOG ===\nData: " + new Date().toLocaleString() + "\nLivello Giocato: 5 (Personalizzata)\n\n";
            debugGameLog += "Difficoltà: " + customConfig.difficolta.toUpperCase() + " | Timer: " + (customConfig.timer ? "Ghigliottina" : "Relax") + " | Max Combo: " + customConfig.maxCombo + " | Vite Iniziali: " + customConfig.vite + "\n";
            debugGameLog += "Continenti: " + customConfig.continenti.map(c => c.toUpperCase()).join(", ") + "\n";
            debugGameLog += "Argomenti: " + (customConfig.stati?"Stati ":"") + (customConfig.capitali?"Capitali ":"") + (customConfig.bandiere?"Bandiere":"") + "\n\n";

            document.getElementById("start-screen").style.display = "none";
            document.getElementById("custom-setup-screen").style.display = "none";
            document.getElementById("header").style.display = "flex";
            document.getElementById("question").style.display = "block";
            document.getElementById("input-area").style.display = "flex";
            homeBtn.style.display = "block"; 
            
            history.pushState(null, null, window.location.href);

            aggiornaUI();
            playTurn();
        }

	window.startLevel6Game = function() {
            document.body.style.overscrollBehavior = "none"; 
            currentLevel = 6;
            vite = 1; 
            
            // 1. Assegna il formato corretto per il motore logico
            if (configL6.argomento === 'bandiere') configL6.formato = 9;  // Bandiera -> Nazione
            else if (configL6.argomento === 'stati') configL6.formato = 1; // Capitale -> Nazione
            else if (configL6.argomento === 'capitali') configL6.formato = 0; // Nazione -> Capitale
            
            // 2. Filtra il database in base al traguardo scelto
            if (configL6.bacino === 'sprint') {
                let fullDb = globalDb.filter(n => n.livello <= 2);
                levelDb = fullDb.sort(() => 0.5 - Math.random()).slice(0, 50); 
            } else if (configL6.bacino === 'onu') {
                levelDb = globalDb.filter(n => n.livello <= 2);
            } else {
                levelDb = globalDb; // Tutte le 253 nazioni
            }
            
            debugGameLog = `=== GEOQUIZ DEBUG LOG ===\nData: ${new Date().toLocaleString()}\nLivello Giocato: 6 (Morte Improvvisa)\n`;
            debugGameLog += `Modalità: ${configL6.bacino.toUpperCase()} | Argomento:${configL6.argomento.toUpperCase()}\n\n`;
                        
            document.getElementById("l6-setup-screen").style.display = "none";
            document.getElementById("start-screen").style.display = "none";
            document.getElementById("header").style.display = "flex";
            document.getElementById("question").style.display = "block";
            document.getElementById("input-area").style.display = "flex";
            homeBtn.style.display = "block"; 
            
            history.pushState(null, null, window.location.href);

            UI.aggiornaHeader(vite, customConfig.vite, maxVite, esatte, punteggio, currentLevel, levelDb.length);
            playTurn();
        };

window.startRecuperoGame = function() {
    // PULIZIA CORRUZIONI E FLAG: Rimuove i doppioni storici e resetta i rinvii
    let uniqueDebiti = [];
    let visti = new Set();
    for (let d of debiti) {
        delete d.rinviato; // Reset rinvio
        let key = d.tdData.targetNode.sigla + "-" + d.tdData.format;
        if (!visti.has(key)) {
            visti.add(key);
            uniqueDebiti.push(d);
        }
    }
    debiti = uniqueDebiti;
    localStorage.setItem('geoQuizDebiti', JSON.stringify(debiti));
    window.initialDebtsCount = debiti.length; // <--- AGGIUNGI QUESTA RIGA PER IL BADGE VENDICATORE

    if (debiti.length < 5) {
        alert("Non hai abbastanza debiti da recuperare (Minimo 5). Gioca per affrontarne di nuovi!");
        return;
    }

    document.body.style.overscrollBehavior = "none"; 
    currentLevel = 8;
    vite = 99; 
    
    // Calcola il limite massimo di turni dinamicamente (Errori x 2, con un minimo di 10)
    window.maxTurniVendetta = Math.max(10, Math.min(30, debiti.length * 2));
    
    debugGameLog = `=== GEOQUIZ DEBUG LOG ===\nData: ${new Date().toLocaleString()}\nModalità: RECUPERO DEBITI\n\n`;
                
    document.getElementById("start-screen").style.display = "none";
    document.getElementById("custom-setup-screen").style.display = "none";
    document.getElementById("l6-setup-screen").style.display = "none";
    document.getElementById("header").style.display = "flex";
    document.getElementById("question").style.display = "block";
    document.getElementById("input-area").style.display = "flex";
    homeBtn.style.display = "block"; 
    
    history.pushState(null, null, window.location.href);

    aggiornaUI();
    playTurn();
};

        function resetGame() {
            clearAutoSave();
            debugGameLog = ""; 
            clearTimeout(actionTimeout); 
            stopTimer();
            document.body.style.overscrollBehavior = "auto"; 
            
            inputEl.disabled = false;    
            submitBtn.disabled = false;
            submitBtn.style.display = "block";
            nextBtn.style.display = "none";
	    document.getElementById("termina-custom-btn").style.display = "none";
            surrenderBtn.style.display = "none";
            inputEl.classList.remove("shake", "correct-flash", "wrong-flash", "warning-flash");
            inputEl.value = "";
            
            eventBadge.style.display = "none";
            eventBadge.innerHTML = "";
            errPanel.style.display = "none";
            
            document.getElementById("start-screen").style.display = "flex";
            document.getElementById("custom-setup-screen").style.display = "none";
            document.getElementById("header").style.display = "none";
            document.getElementById("question").style.display = "none";
            document.getElementById("input-area").style.display = "none";
            document.getElementById("bandiera-container").style.display = "none";
            document.getElementById("game-over-screen").style.display = "none";
            timerContainer.style.display = "none";
            comboTracker.style.display = "none";
            homeBtn.style.display = "none"; 
            
            vite = 3; esatte = 0; punteggio = 0; prossimoCuore = 750;
            currentStreak = 0; bestStreak = 0; fotofinishCount = 0; grazieRicevuteCount = 0; dejavuPenalties = 0; forcedMalusCount = 0;
            currentStreakOneLife = 0; bestStreakOneLife = 0;
            erroriCommessi = []; comboInserted = []; nazioniUsate = [];
            logQuestionCounter = 0; 
            recentTargets = [];
        
            endlessVittoriaSbloccata = false;
            window.pendingVictory = false;
            window.pendingDefeat = false;
            nextBtn.innerText = "PROSSIMA DOMANDA ➔";
            
            document.getElementById("ritirati-btn").style.display = "none";
            document.getElementById("continua-btn").style.display = "none";
            inputEl.style.color = "";
            
            nazioniDigitateCount = {}; nazioniIgnorateCount = {}; 
            totalActiveTimeMs = 0; totalAnswersSubmitted = 0;
            document.getElementById("top5-nations").style.display = "none";

	    let btnVendetta = document.getElementById("btn-vendetta");
if (btnVendetta) {
    if (debiti.length >= 5) {
        btnVendetta.style.display = "block";
        btnVendetta.innerHTML = `<strong>🎯 RECUPERO DEBITI</strong><div class="level-desc">${debiti.length} in sospeso</div>`;
    } else {
        btnVendetta.style.display = "none";
    }
}

            aggiornaUI();

        }

        window.playAgain = function() {
    let lvlToRestart = currentLevel; 
    resetGame(); 
    
    setTimeout(() => {
        if (lvlToRestart === 5) {
            startCustomGame();
        } else if (lvlToRestart === 6) {
            startLevel6Game();
        } else if (lvlToRestart === 8) {
            startRecuperoGame(); // <-- FIX RIGIOCA PER I DEBITI
        } else {
            startGame(lvlToRestart); 
        }
    }, 50);
};

        function getPreposizioneArea(area) {
            if (!area) return "";
            const a = area.trim();
            const aUpper = a.toUpperCase();
            if (aUpper === "ANDE") return "sulle <strong>ANDE</strong>";
            if (aUpper === "MEDITERRANEO" || aUpper === "GOLFO DI GUINEA") return "sul <strong>" + aUpper + "</strong>";
            if (aUpper === "CARAIBI" || aUpper === "BALCANI" || aUpper === "PAESI BALTICI") return "nei <strong>" + aUpper + "</strong>";
            if (aUpper === "SUBCONTINENTE INDIANO" || aUpper === "SUD-EST ASIATICO" || aUpper === "MEDIO ORIENTE" || aUpper === "CAUCASO" || aUpper === "CORNO D'AFRICA" || aUpper === "BENELUX") return "nel <strong>" + aUpper + "</strong>";
            if (aUpper.startsWith("PENISOLA")) return "nella <strong>" + aUpper + "</strong>";
            return "in <strong>" + aUpper + "</strong>";
        }
        
        function getPreposizioneAreaNegativa(area, num) {
            if (!area) return "";
            const a = area.trim().toUpperCase();
            const verbo = num === 1 ? "si trovi" : "si trovino";
            
            if (a === "ANDE") return "che <span class='negative-constraint'>NON</span> " + verbo + " sulle <strong>ANDE</strong>";
            if (a === "MEDITERRANEO" || a === "GOLFO DI GUINEA") return "che <span class='negative-constraint'>NON</span> " + verbo + " sul <strong>" + a + "</strong>";
            if (a === "CARAIBI" || a === "BALCANI" || a === "PAESI BALTICI") return "che <span class='negative-constraint'>NON</span> " + verbo + " nei <strong>" + a + "</strong>";
            if (a === "SUBCONTINENTE INDIANO" || a === "SUD-EST ASIATICO" || a === "MEDIO ORIENTE" || a === "CAUCASO" || a === "CORNO D'AFRICA" || a === "BENELUX") return "che <span class='negative-constraint'>NON</span> " + verbo + " nel <strong>" + a + "</strong>";
            if (a.startsWith("PENISOLA")) return "che <span class='negative-constraint'>NON</span> " + verbo + " nella <strong>" + a + "</strong>";
            return "che <span class='negative-constraint'>NON</span> " + verbo + " in <strong>" + a + "</strong>";
        }
        
        function calcolaPuntiDomandaL1_3(format, numSoluzioni, isComboInception = false) {
            // Se NON è una domanda di confini derivata, dai il punteggio fisso
            if (!isComboInception) {
                if (format === 10) return 90; 
                if (format === 0 || format === 1 || format === 9) return 50;
            }
            // Altrimenti calcola in base a quanto era facile/difficile!
            if (numSoluzioni === 1) return 150;
            if (numSoluzioni === 2) return 120;
            if (numSoluzioni === 3) return 90;
            if (numSoluzioni >= 4 && numSoluzioni <= 5) return 60;
            return 30; 
        }

        function generaDistrattori(td) {
            let options = [];
            let correctStr = (td.format === 0) ? capitalize(td.targetNode.capitale) : (td.format === 13 ? td.targetNode.nome : capitalize(td.targetNode.nome));
            options.push({ text: correctStr, sigla: td.targetNode.sigla, isCorrect: true });
            
            // Estrae tutte le parole chiave dalla domanda (rimuovendo la punteggiatura)
            let qTextLower = td.questionText.toLowerCase();
            
            let pool = levelDb.filter(c => {
                if (c.sigla === td.targetNode.sigla) return false; // Non può essere il bersaglio
                if (td.validSiglas && td.validSiglas.includes(c.sigla)) return false; // FIX: Esclude SEMPRE tutte le altre risposte valide
                
                // Se il nome della nazione è palesemente scritto nella domanda, scartalo!
                let cNames = [c.nome.toLowerCase(), ...c.alias_paese];
                let isNamedInQuestion = cNames.some(name => new RegExp(`\\b${name}\\b`).test(qTextLower));
                if (isNamedInQuestion) return false;
                
                return true;
            });
            
            let wrongPool = [];
            
            if (td.format === 13 || td.format === 9) {
                // --- SCORING SYSTEM PER LE TRAPPOLE VISIVE ---
                let targetColors = [...new Set([...td.targetNode.colori_base, ...td.targetNode.colori_emblema])];
                let targetFormats = td.targetNode.formati_bandiera || [];
                let targetSymbols = td.targetNode.simboli || [];
                
                // Diamo un "voto di somiglianza" a tutte le nazioni del bacino
                let scoredPool = pool.map(c => {
                    let score = 0;
                    
                    // 1. Colori (+1 punto per ogni colore in comune)
                    let cCols = [...new Set([...c.colori_base, ...c.colori_emblema])];
                    let sharedColors = cCols.filter(col => targetColors.includes(col)).length;
                    score += sharedColors * 1; 
                    
                    // 2. Geometria (+3 punti se condividono il formato base)
                    let sharedFormats = c.formati_bandiera.filter(f => targetFormats.includes(f)).length;
                    if (sharedFormats > 0) score += 3;
                    
                    // 3. Simboli (+2 punti se condividono un simbolo, es. stella o mezzaluna)
                    let sharedSymbols = c.simboli.filter(s => targetSymbols.includes(s)).length;
                    if (sharedSymbols > 0) score += 2; 
                    
                    return { country: c, score: score };
                });
                
                // Ordiniamo le nazioni dalla più simile (voto alto) alla meno simile
                scoredPool.sort((a, b) => b.score - a.score);
                
                // Prendiamo solo le Top 8 "gemelle" per creare la rete della trappola
                let topCandidates = scoredPool.slice(0, 8).map(item => item.country);
                
                // Mescoliamo la Top 8 per uccidere il "Pattern Recognition" e dare imprevedibilità
                wrongPool = topCandidates;

            } else {
                // --- LOGICA GEOGRAFICA PER LE DOMANDE NORMALI ---
                wrongPool = pool.filter(c => {
                    let isConf = td.targetNode.confini.includes(c.nome.toLowerCase()) || td.targetNode.confini.some(b => c.alias_paese.includes(b));
                    let isMicro = (c.aree.length > 1 && td.targetNode.aree.length > 1 && c.aree[1] === td.targetNode.aree[1]);
                    return (td.targetNode.aree.length <= 1) ? isConf : (isConf || isMicro);
                });
            }
            
            // Rete di emergenza: se per qualche motivo il filtro restringe troppo, pesca a caso
            if (wrongPool.length < NUM_OPZIONI - 1) wrongPool = pool.sort(() => 0.5 - Math.random());
            if (td.format === 0) wrongPool = wrongPool.filter(c => c.capitale); // Solo nazioni con capitali
            
            // Estrazione finale dei distrattori (pesca i primi 2 dalla wrongPool mescolata)
            wrongPool.sort(() => 0.5 - Math.random()).slice(0, NUM_OPZIONI - 1).forEach(c => {
                let wStr = (td.format === 0) ? capitalize(c.capitale) : (td.format === 13 ? c.nome : capitalize(c.nome));
                options.push({ text: wStr, sigla: c.sigla, isCorrect: false });
            });
            
            return options.sort(() => 0.5 - Math.random());
        }

	function generateQuestion() {
            let td;
            
            if (currentLevel === 8) {
                let validDebts = debiti.filter(d => !d.rinviato);
                if (voiceModeActive) {
                    validDebts = validDebts.filter(d => ![9, 10, 13].includes(d.tdData.format));
                    if (validDebts.length === 0) validDebts = debiti.filter(d => !d.rinviato); // Fallback
                }
                let rndIdx = Math.floor(Math.random() * validDebts.length);
                let realIdx = debiti.indexOf(validDebts[rndIdx]);
                td = Object.assign({}, validDebts[rndIdx].tdData);
                td.debitoIndex = realIdx;
                return td; // Il clone ha già il testo pronto, usciamo subito!
            }
            
            let availableFormats = [];
            
            if (currentLevel === 0) {
                availableFormats = [0, 1, 7, 9, 13];
            } else if (currentLevel === 7) {
                // IL LIVELLO SEGRETO "SENZA MANI" (Tutti i formati testuali del Livello 2)
                availableFormats = [0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12];
            } else if (currentLevel === 6) {
                availableFormats = [configL6.formato]; 
            } else if (currentLevel === 5) {
                if (customConfig.stati) availableFormats.push(2, 3, 4, 5, 7, 8);
                if (customConfig.capitali) availableFormats.push(0, 1, 6, 10);
                if (customConfig.bandiere) availableFormats.push(9, 11);
                if (customConfig.bandiere && (customConfig.stati || customConfig.capitali)) availableFormats.push(12);
                if (availableFormats.length === 0) availableFormats = [0, 1];
            } else {
                availableFormats = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12]; 
                if (currentLevel > 1) availableFormats.push(10); 
            }

            // 🛑 SE IL MICROFONO È ACCESO, RIMUOVE SOLO LE DOMANDE CON IMMAGINI A SCHERMO
            if (voiceModeActive) {
                availableFormats = availableFormats.filter(f => ![9, 10, 13].includes(f));
                if (availableFormats.length === 0) availableFormats = [0, 1]; // ⚠️ La rete di sicurezza vitale!
            }

            let format = availableFormats[Math.floor(Math.random() * availableFormats.length)];
            
            // --- SISTEMA DI MEMORIA INTELLIGENTE GLOBALE (Anti-Doppione) ---
            // Filtra: cerca nazioni NON ancora uscite con questo specifico formato
            let availableDb = levelDb.filter(function(n) {
                return !recentTargets.includes(n.sigla + "-" + format);
            });
            
            // LA VALVOLA DEL GIOCATORE SADICO (Domanda 751+)
            if (availableDb.length === 0) {
                // Se hai esaurito le nazioni per questo formato, svuota la memoria SOLO per questo formato
                recentTargets = recentTargets.filter(function(item) {
                    return !item.endsWith("-" + format);
                });
                availableDb = levelDb; 
            }
            
            let nazioneEstratta = availableDb[Math.floor(Math.random() * availableDb.length)];
            
            // Memorizza la coppia Nazione-Formato (Es. "IT-0")
            recentTargets.push(nazioneEstratta.sigla + "-" + format);
            
            // Rimosso il limite di 15 turni! La memoria ora è illimitata.
            
            td = { format: format, targetNode: nazioneEstratta, numVariables: 1, isComboInception: false };
            
            if (td.targetNode.aree && td.targetNode.aree.length > 0) {
                if (td.targetNode.aree.length > 1) {
                    if (Math.random() <= 0.35) {
                        td.selectedArea = td.targetNode.aree[0];
                    } else {
                        let subAreas = td.targetNode.aree.slice(1);
                        td.selectedArea = subAreas[Math.floor(Math.random() * subAreas.length)];
                    }
                } else {
                    td.selectedArea = td.targetNode.aree[0];
                }
            }

            if (format === 1 && !td.targetNode.capitale) return generateQuestion();
            if (format === 2 && td.targetNode.colori_base.length === 0) return generateQuestion();
            if (format === 3 && td.targetNode.simboli.length === 0 && td.targetNode.colori_emblema.length === 0) return generateQuestion();
            if (format === 4 && (td.targetNode.confini.length < 2 || !td.targetNode.indipendente)) return generateQuestion();

            let lvlCheckNeg = (currentLevel === 5 && customConfig.difficolta !== 'facile') ? true : (currentLevel >= 2 && currentLevel !== 5);

            if (format === 5) {
                if (!td.targetNode.indipendente || td.targetNode.confini.length === 0 || td.targetNode.confini.length > 3) return generateQuestion();
                if (lvlCheckNeg && td.targetNode.aree.length > 0) { td.reqArea = td.selectedArea; td.numVariables++; }
            }
            if (format === 6) {
                if (!td.targetNode.capitale || td.targetNode.aree.length === 0) return generateQuestion();
                td.varEnigmistica = Math.floor(Math.random() * 3);
                // Rimuove gli accenti prima di estrarre la lettera
                let capPulita = td.targetNode.capitale.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
                td.reqCapInit = capPulita.charAt(0).toUpperCase();
                td.reqCapFin = capPulita.charAt(capPulita.length - 1).toUpperCase();
                td.numVariables++;
            }

            if (format === 7) {
                if (!td.targetNode.indipendente || td.targetNode.confini.length === 0) return generateQuestion();
            }
            
            if (format === 8) {
                td.reqGeo = td.targetNode.tipoGeo; 
                if (['isola', 'costiera'].includes(td.reqGeo) && Math.random() > 0.5) td.reqGeo = 'marittima';
                if (lvlCheckNeg && td.targetNode.aree.length > 0) { td.reqArea = td.selectedArea; td.numVariables++; }
                if ((currentLevel >= 3 && currentLevel !== 7) || currentLevel === 5) { td.reqInit = td.targetNode.nome.charAt(0).toUpperCase(); td.numVariables++; }
                
                if (!td.reqArea && !td.reqInit && !td.negColor) {
                    if (td.targetNode.aree && td.targetNode.aree.length > 0) {
                        td.reqArea = td.selectedArea;
                    }
                }
            }
            
            if (format === 11) {
                if (td.targetNode.formati_bandiera.length === 0) return generateQuestion();
                let pool = [];
                if (td.targetNode.aree.length > 0) pool.push('area');
                if (td.targetNode.colori_base.length > 0) pool.push('colore');
                pool.push('geo');
                if (lvlCheckNeg && td.targetNode.capitale) pool.push('capitale');
                if ((currentLevel >= 3 && currentLevel !== 7) || currentLevel === 5) pool.push('iniziale');
                
                pool.sort(() => 0.5 - Math.random());
                let numConditions = (currentLevel === 1 || (currentLevel === 5 && customConfig.difficolta === 'facile')) ? 1 : (Math.random() > 0.5 ? 1 : 2);
                let selectedConditions = pool.slice(0, numConditions);
                
                if (selectedConditions.includes('capitale') && selectedConditions.includes('iniziale')) {
                    let replacement = pool.find(p => !selectedConditions.includes(p));
                    let removeIdx = Math.random() < 0.5 ? selectedConditions.indexOf('capitale') : selectedConditions.indexOf('iniziale');
                    if (replacement) selectedConditions[removeIdx] = replacement;
                    else selectedConditions.splice(removeIdx, 1);
                }
                
                td.reqFormato = td.targetNode.formati_bandiera[Math.floor(Math.random() * td.targetNode.formati_bandiera.length)];

                if (selectedConditions.includes('area')) { td.reqArea = td.selectedArea; td.numVariables++; }
                if (selectedConditions.includes('colore')) { 
                    // FIX ANTI-RIPETIZIONE: Non dire "contiene X" se la caratteristica visiva ha già quel colore (maschile o femminile)
                    let coloreScelto = td.targetNode.colori_base[0];
                    let formatoText = td.reqFormato.toLowerCase();
                    
                    // Funzione che taglia la "o" finale (es. "rosso" -> "ross", "bianco" -> "bianc") per beccare anche "rossa" o "bianca". 
                    // I colori come "verde" o "blu" restano identici.
                    let getRadice = (col) => col.endsWith("o") ? col.slice(0, -1) : col;
                    
                    if (formatoText.includes(getRadice(coloreScelto))) {
                        let altColors = td.targetNode.colori_base.filter(c => !formatoText.includes(getRadice(c)));
                        if (altColors.length > 0) {
                            coloreScelto = altColors[0];
                            td.reqColor = coloreScelto; 
                            td.numVariables++;
                        } else {
                            // Se l'unico colore base del paese è già nominato, annulliamo questa condizione (silenzio elegante)
                            let idx = selectedConditions.indexOf('colore');
                            if (idx > -1) selectedConditions.splice(idx, 1);
                        }
                    } else {
                        td.reqColor = coloreScelto; 
                        td.numVariables++;
                    }
                }
                if (selectedConditions.includes('geo')) { 
                    td.reqGeo = td.targetNode.tipoGeo; 
                    if (['isola', 'costiera'].includes(td.reqGeo) && Math.random() > 0.5) td.reqGeo = 'marittima';
                    td.numVariables++; 
                }
                if (selectedConditions.includes('capitale')) { td.reqCapInit = td.targetNode.capitale.charAt(0).toUpperCase(); td.numVariables++; }
                if (selectedConditions.includes('iniziale')) { td.reqInit = td.targetNode.nome.charAt(0).toUpperCase(); td.numVariables++; }
            }

            if (format === 12) {
                let allTargetColors = [...new Set([...td.targetNode.colori_base, ...td.targetNode.colori_emblema])];
                if (allTargetColors.length < 2) return generateQuestion();
                
                let cBase = allTargetColors.sort(() => 0.5 - Math.random());
                let numCol = (cBase.length >= 3 && Math.random() > 0.5) ? 3 : 2;
                td.f12Colors = cBase.slice(0, numCol);
                
                if (numCol === 3) td.numVariables++;
                
                td.f12AskCapital = false;
                let allowCap = ((currentLevel >= 3 && currentLevel !== 7) || currentLevel === 5);
                if (currentLevel === 5 && !customConfig.capitali) allowCap = false;
                if (allowCap && td.targetNode.capitale && Math.random() < 0.5) {
                    td.f12AskCapital = true;
                }
                if (currentLevel === 5 && !customConfig.stati) {
                    td.f12AskCapital = true;
                }
                
                let pool = [];
                if (td.targetNode.aree.length > 0) pool.push('area');
                if (td.targetNode.simboli.length > 0) pool.push('symbol');
                pool.push('initial');
                pool.sort(() => 0.5 - Math.random());
                
                if (td.f12AskCapital) {
                    td.disableSmartNeg = true; 
                    let choice = pool[0];
                    if (choice === 'area') { td.reqArea = td.selectedArea; td.numVariables++; }
                    else if (choice === 'symbol') { td.f12RequiresSymbol = td.targetNode.simboli[Math.floor(Math.random() * td.targetNode.simboli.length)]; td.numVariables++; }
                    else if (choice === 'initial') { td.reqInit = td.targetNode.nome.charAt(0).toUpperCase(); td.numVariables++; }
                } else {
                    let varsToPick = Math.random() > 0.6 ? 2 : 1;
                    let choices = pool.slice(0, varsToPick);
                    if (choices.includes('area')) { td.reqArea = td.selectedArea; td.numVariables++; }
                    if (choices.includes('symbol')) { td.f12RequiresSymbol = td.targetNode.simboli[Math.floor(Math.random() * td.targetNode.simboli.length)]; td.numVariables++; }
                    if (choices.includes('initial')) { td.reqInit = td.targetNode.nome.charAt(0).toUpperCase(); td.numVariables++; }
                }
            }

            if ((currentLevel === 4 || currentLevel === 5) && [0, 1, 9, 10].includes(format)) {
                let validBordersCount = 0;
                for (let c of getAnswerPool(currentLevel)) {
                    let cNames = [c.nome.toLowerCase(), ...c.alias_paese];
                    if (c.indipendente && cNames.some(n => td.targetNode.confini.includes(n))) {
                        if (format === 0 || format === 10) {
                            if (c.capitale) validBordersCount++;
                        } else validBordersCount++;
                    }
                }
                if (validBordersCount >= 2 && Math.random() < 0.8) td.isComboInception = true;
            }

            if (format === 2) {
                let hasSymbols = td.targetNode.simboli.length > 0;
                if (lvlCheckNeg && Math.random() > 0.5 && hasSymbols) {
                    td.f2RequiresSymbol = td.targetNode.simboli[Math.floor(Math.random() * td.targetNode.simboli.length)];
                    td.numVariables++;
                }
            }

            if (format === 3) {
                let isSimbolo = td.targetNode.simboli.length > 0;
                td.elemScelto = isSimbolo ? td.targetNode.simboli[Math.floor(Math.random() * td.targetNode.simboli.length)] : td.targetNode.colori_emblema[Math.floor(Math.random() * td.targetNode.colori_emblema.length)];
                td.isColoreEmblema = !isSimbolo;
                
                let f3Variant = 0; 
                if (lvlCheckNeg) {
                    let r = Math.random();
                    // Roulette sbilanciata per favorire l'emersione dei fantasmi
                    if (r < 0.17) f3Variant = 1;      // 17% Area
                    else if (r < 0.34) f3Variant = 2; // 17% Colore extra
                    else if (r < 0.51) f3Variant = 3; // 17% Iniziale
                    else f3Variant = 4;               // 49% Colori di Base
                }
                
                if (f3Variant === 1 && td.targetNode.aree.length === 0) f3Variant = 0;
                if (f3Variant === 2 && td.targetNode.colori_base.length === 0) f3Variant = 0;
                
                if (f3Variant === 1) { td.reqArea = td.selectedArea; td.numVariables++; }
                if (f3Variant === 2) { 
                    let coloreScelto = td.targetNode.colori_base[0];
                    if (td.isColoreEmblema && coloreScelto === td.elemScelto) {
                        let altColors = td.targetNode.colori_base.filter(c => c !== td.elemScelto);
                        if (altColors.length > 0) {
                            coloreScelto = altColors[0];
                        } else {
                            f3Variant = 0; 
                        }
                    }
                    if (f3Variant === 2) {
                        td.reqColor = coloreScelto; 
                        td.numVariables++; 
                    }
                }
                if (f3Variant === 3) { td.reqInit = td.targetNode.nome.charAt(0).toUpperCase(); td.numVariables++; }

                // --- INIEZIONE FANTASMI (Variante 4 della Roulette) ---
                if (f3Variant === 4) {
                    let cBase = td.targetNode.colori_base.length;
                    
                    // Dal Lv3 in poi (escluso Lv7) per l'ESATTAMENTE, mentre l'ALMENO parte dal Lv2
                    let lvlCheckExact = (currentLevel === 5 && customConfig.difficolta === 'difficile') ? true : (currentLevel >= 3 && currentLevel !== 5 && currentLevel !== 7);
                    
                    if (cBase === 2 && lvlCheckExact) {
                        td.exactBaseColors = 2;
                        td.numVariables++;
                    } else if (cBase >= 4) {
                        td.minBaseColors = 4;
                        td.numVariables++;
                    } else {
                        // Per i tricolori o per i bicolori a Livello 2, la variante evapora silente
                        f3Variant = 0; 
                    }
                }
            }

            if (format === 4) {
                let cShuffled = [...td.targetNode.confini].sort(() => 0.5 - Math.random());
                td.reqConf1 = cShuffled[0];
                td.reqConf2 = cShuffled[1];
                td.numVariables = 2;
            }

td.buildQuestionText = (num) => {
                let areaP = td.selectedArea ? getPreposizioneArea(td.selectedArea) : "";
                
                let nI = "<span class='target-highlight'>NAZIONE INDIPENDENTE</span>";
                let nI_p = `<span class='target-highlight'>${num} NAZIONI INDIPENDENTI</span>`;
                let sT = "<span class='target-highlight'>STATO O TERRITORIO</span>";
                let sT_p = `<span class='target-highlight'>${num} STATI O TERRITORI</span>`;
                let sTI = "<span class='target-highlight'>STATO O TERRITORIO</span> <strong>INSULARE</strong>";
                let sTI_p = `<span class='target-highlight'>${num} STATI O TERRITORI</span> <strong>INSULARI</strong>`;
                let cS = "<span class='target-highlight' style='color:#2196f3;'>CAPITALE</span>";
                let cS_p = `<span class='target-highlight' style='color:#2196f3;'>${num} CAPITALI</span>`;

                // Funzioni grammaticali intelligenti
                const artCol = (c) => ['a','e','i','o','u'].includes(c.charAt(0).toLowerCase()) ? "l'<span style='color:#ffd700; font-weight:bold;'>" + c.toUpperCase() + "</span>" : "il colore <span style='color:#ffd700; font-weight:bold;'>" + c.toUpperCase() + "</span>";
                const unisci = (arr) => arr.length > 1 ? arr.slice(0, -1).map(x=>`<span style='color:#ffd700; font-weight:bold;'>${x.toUpperCase()}</span>`).join(', ') + " e <span style='color:#ffd700; font-weight:bold;'>" + arr[arr.length - 1].toUpperCase() + "</span>" : `<span style='color:#ffd700; font-weight:bold;'>${arr[0].toUpperCase()}</span>`;

                let cloneHint = "";
                if (format === 9 || format === 10) {
                    let cloniSempre = ['TD', 'RO', 'FR', 'MF'];
                    let cloniLvl2 = ['ID', 'MC'];
                    if (cloniSempre.includes(td.targetNode.sigla) || (currentLevel === 2 && cloniLvl2.includes(td.targetNode.sigla))) {
                        let areaPrincipale = td.targetNode.aree[0] || "";
                        if (areaPrincipale) {
                            let areaCorretta = getPreposizioneArea(areaPrincipale).replace(/<\/?strong>/g, '').toLowerCase();
                            cloneHint = ` (${areaCorretta})`;
                        }
                    }
                }

                let finalQ = "";

                switch(format) {
                    case 0:
                        if (num === 1) finalQ = td.isComboInception ? `Nomina 1 ${cS} di uno <strong>STATO INDIPENDENTE</strong> che confina via terra con la nazione <strong>${td.targetNode.nome.toUpperCase()}</strong>.` : `Qual è la ${cS} della nazione <strong>${td.targetNode.nome.toUpperCase()}</strong>?`;
                        else finalQ = td.isComboInception ? `Nomina ${cS_p} di altrettanti <strong>STATI INDIPENDENTI</strong> che confinano via terra con la nazione <strong>${td.targetNode.nome.toUpperCase()}</strong>.` : "";
                        break;
                    case 1:
                        if (num === 1) finalQ = td.isComboInception ? `Nomina 1 ${nI} che confina via terra con lo Stato la cui capitale è <strong>${td.targetNode.capitale.toUpperCase()}</strong>.` : `Di quale ${sT} è capitale la città di <strong>${td.targetNode.capitale.toUpperCase()}</strong>?`;
                        else finalQ = td.isComboInception ? `Nomina ${nI_p} che confinano via terra con lo Stato la cui capitale è <strong>${td.targetNode.capitale.toUpperCase()}</strong>.` : "";
                        break;
                    case 2:
                        let uniciStr = td.targetNode.colori_base.length === 1 ? "UNICO colore di BASE" : "UNICI colori di BASE";
                        if (num === 1) {
                            if (td.f2RequiresSymbol) finalQ = `Nomina 1 ${sT} la cui bandiera ha TRA I COLORI DI BASE ${artCol(td.f2Color || td.targetNode.colori_base[0])} e raffigura l'elemento grafico <strong>${td.f2RequiresSymbol.toUpperCase()}</strong>.`;
                            else finalQ = `Nomina 1 ${sT} la cui bandiera ha come ${uniciStr} ${unisci(td.targetNode.colori_base)}.`;
                        } else {
                            if (td.f2RequiresSymbol) finalQ = `Nomina ${sT_p} le cui bandiere hanno TRA I COLORI DI BASE ${artCol(td.f2Color || td.targetNode.colori_base[0])} e raffigurano l'elemento grafico <strong>${td.f2RequiresSymbol.toUpperCase()}</strong>.`;
                            else finalQ = `Nomina ${sT_p} le cui bandiere hanno come ${uniciStr} ${unisci(td.targetNode.colori_base)}.`;
                        }
                        break;
                    case 3:
                        let f3P = num > 1;
                        let bT = f3P ? `Nomina ${sT_p}` : `Nomina 1 ${sT}`;
                        if (td.reqArea) bT += ` ${areaP}`;
                        if (td.reqInit) bT += f3P ? ` che iniziano con la lettera <strong>${td.reqInit.toUpperCase()}</strong>` : ` che inizia con la lettera <strong>${td.reqInit.toUpperCase()}</strong>`;

                        let bandiereStr = f3P ? "le cui bandiere" : "la cui bandiera";
                        bT += td.reqInit ? `, ${bandiereStr} ` : ` ${bandiereStr} `;

                        let ha = f3P ? "hanno" : "ha";
                        let vRaff = f3P ? "raffigurano" : "raffigura";
                        let vInc = f3P ? "includono" : "include";

                        let azioni = [];
                        if (td.exactBaseColors) azioni.push(`${ha} ESATTAMENTE <strong>${td.exactBaseColors}</strong> colori di BASE`);
                        if (td.minBaseColors) azioni.push(`${ha} ALMENO <strong>${td.minBaseColors}</strong> colori di BASE`);
                        if (td.reqColor) azioni.push(`${vInc} ${artCol(td.reqColor)}`);

                        let raffText = td.isColoreEmblema ? `${vRaff} un elemento grafico di colore <strong>${td.elemScelto.toUpperCase()}</strong>` : `${vRaff} l'elemento grafico <strong>${td.elemScelto.toUpperCase()}</strong>`;

                        if (azioni.length > 0) {
                            bT += azioni.join(", ") + " e " + raffText;
                        } else {
                            bT += raffText;
                        }

                        if (td.negColor) bT += f3P ? ` ma <span class='negative-constraint'>NON</span> contengono ${artCol(td.negColor)}` : ` ma <span class='negative-constraint'>NON</span> contiene ${artCol(td.negColor)}`;

                        finalQ = bT + ".";
                        break;
                    case 4:
                        let f4t = (num === 1) ? `Nomina 1 ${nI} che confina via terra SIA con <strong>${td.reqConf1.toUpperCase()}</strong> SIA con <strong>${td.reqConf2.toUpperCase()}</strong>` : `Nomina ${nI_p} che confinano via terra SIA con <strong>${td.reqConf1.toUpperCase()}</strong> SIA con <strong>${td.reqConf2.toUpperCase()}</strong>`;
                        if (td.negBorders && td.negBorders.length > 0) {
                            let negB = td.negBorders.map(b => `<strong>${b.toUpperCase()}</strong>`);
                            if (negB.length === 1) f4t += ` ma <span class='negative-constraint'>NON</span> con ${negB[0]}`;
                            else f4t += ` ma <span class='negative-constraint'>NON</span> con ${negB.slice(0, -1).join(", <span class='negative-constraint'>NON</span> con ")} e <span class='negative-constraint'>NON</span> con ${negB[negB.length - 1]}`;
                        }
                        finalQ = f4t + ".";
                        break;
                    case 5:
                        let confTesto1 = td.targetNode.confini.length === 1 ? "ESATTAMENTE <strong>1</strong> stato" : `ESATTAMENTE <strong>${td.targetNode.confini.length}</strong> stati`;
                        if (num === 1) {
                            let t5 = `Nomina 1 ${nI}`;
                            if (td.reqArea) t5 += ` ${areaP}`;
                            t5 += ` che confina via terra con ${confTesto1}.`;
                            finalQ = t5;
                        } else {
                            let t5 = `Nomina ${nI_p}`;
                            if (td.reqArea) t5 += ` ${areaP}`;
                            t5 += ` che confinano via terra con ${confTesto1}.`;
                            finalQ = t5;
                        }
                        break;
                    case 6:
                        if (num === 1) {
                            if (td.varEnigmistica === 0) finalQ = `Nomina 1 ${cS} ${areaP} che inizia con la lettera <strong>${td.reqCapInit.toUpperCase()}</strong>.`;
                            if (td.varEnigmistica === 1) finalQ = `Nomina 1 ${cS} ${areaP} che finisce con la lettera <strong>${td.reqCapFin.toUpperCase()}</strong>.`;
                            if (td.varEnigmistica === 2) finalQ = `Nomina 1 ${cS} ${areaP} che inizia per <strong>${td.reqCapInit.toUpperCase()}</strong> e finisce per <strong>${td.reqCapFin.toUpperCase()}</strong>.`;
                        } else {
                            if (td.varEnigmistica === 0) finalQ = `Nomina ${cS_p} ${areaP} che iniziano con la lettera <strong>${td.reqCapInit.toUpperCase()}</strong>.`;
                            if (td.varEnigmistica === 1) finalQ = `Nomina ${cS_p} ${areaP} che finiscono con la lettera <strong>${td.reqCapFin.toUpperCase()}</strong>.`;
                            if (td.varEnigmistica === 2) finalQ = `Nomina ${cS_p} ${areaP} che iniziano per <strong>${td.reqCapInit.toUpperCase()}</strong> e finiscono per <strong>${td.reqCapFin.toUpperCase()}</strong>.`;
                        }
                        break;
                   case 7:
                        if (num === 1) finalQ = `Nomina 1 ${nI} che confina via terra con <strong>${td.targetNode.confini[0].toUpperCase()}</strong>.`;
                        else finalQ = `Nomina ${nI_p} che confinano via terra con <strong>${td.targetNode.confini[0].toUpperCase()}</strong>.`;
                        break;
                    case 8:
                        let t8 = "";
                        if (num === 1) {
                            if (td.reqGeo === 'isola') t8 = `Nomina 1 ${sTI}`;
                            else if (td.reqGeo === 'costiera') t8 = `Nomina 1 <span class='target-highlight'>STATO CONTINENTALE</span> CON <strong>SBOCCO SUL MARE</strong> (non insulare)`;
                            else if (td.reqGeo === 'marittima') t8 = `Nomina 1 <span class='target-highlight'>STATO O TERRITORIO</span> CON <strong>SBOCCO SUL MARE</strong>`;
                            else if (td.reqGeo === 'interna') t8 = `Nomina 1 <span class='target-highlight'>STATO O TERRITORIO</span> <strong>SENZA SBOCCHI SUL MARE</strong>`;
                            
                            if (td.reqArea) t8 += ` ${areaP}`;
                            if (td.reqInit) t8 += ` che inizia con la lettera <strong>${td.reqInit.toUpperCase()}</strong>`;
                            if (td.negColor) {
                                t8 += (td.reqInit) ? ` e la cui bandiera ` : ` la cui bandiera `;
                                t8 += `<span class='negative-constraint'>NON</span> contiene ${artCol(td.negColor)}`;
                            }
                        } else {
                            if (td.reqGeo === 'isola') t8 = `Nomina ${sTI_p}`;
                            else if (td.reqGeo === 'costiera') t8 = `Nomina <span class='target-highlight'>${num} STATI CONTINENTALI</span> CON <strong>SBOCCO SUL MARE</strong> (Non insulari)`;
                            else if (td.reqGeo === 'marittima') t8 = `Nomina <span class='target-highlight'>${num} STATI O TERRITORI</span> CON <strong>SBOCCO SUL MARE</strong>`;
                            else if (td.reqGeo === 'interna') t8 = `Nomina <span class='target-highlight'>${num} STATI O TERRITORI</span> <strong>SENZA SBOCCHI SUL MARE</strong>`;
                            
                            if (td.reqArea) t8 += ` ${areaP}`;
                            if (td.reqInit) t8 += ` che iniziano con la lettera <strong>${td.reqInit.toUpperCase()}</strong>`;
                            if (td.negColor) {
                                t8 += (td.reqInit) ? ` e le cui bandiere ` : ` le cui bandiere `;
                                t8 += `<span class='negative-constraint'>NON</span> contengono ${artCol(td.negColor)}`;
                            }
                        }
                        finalQ = t8 + ".";
                        break;
                    case 9:
                        if (num === 1) finalQ = td.isComboInception ? `Nomina 1 ${nI} che confina via terra con il Paese${cloneHint} di <strong>QUESTA BANDIERA</strong>.` : `Di quale ${sT}${cloneHint} è questa bandiera?`;
                        else finalQ = td.isComboInception ? `Nomina ${nI_p} che confinano via terra con il Paese${cloneHint} di <strong>QUESTA BANDIERA</strong>.` : "";
                        break;
                    case 10:
                        if (num === 1) finalQ = td.isComboInception ? `Nomina 1 ${cS} di uno <strong>STATO INDIPENDENTE</strong> che confina via terra con il Paese${cloneHint} di <strong>QUESTA BANDIERA</strong>.` : `Qual è la ${cS} di questo <strong>STATO O TERRITORIO</strong>${cloneHint}?`;
                        else finalQ = td.isComboInception ? `Nomina ${cS_p} di altrettanti <strong>STATI INDIPENDENTI</strong> che confinano via terra con il Paese${cloneHint} di <strong>QUESTA BANDIERA</strong>.` : "";
                        break;
                    case 11:
                        let t11 = "";
                        if (num === 1) {
                            if (td.reqGeo === 'isola') t11 = `Nomina 1 ${sTI}`;
                            else if (td.reqGeo === 'costiera') t11 = `Nomina 1 <span class='target-highlight'>STATO CONTINENTALE</span> CON <strong>SBOCCO SUL MARE</strong> (non insulare)`;
                            else if (td.reqGeo === 'marittima') t11 = `Nomina 1 <span class='target-highlight'>STATO O TERRITORIO</span> CON <strong>SBOCCO SUL MARE</strong>`;
                            else if (td.reqGeo === 'interna') t11 = `Nomina 1 <span class='target-highlight'>STATO O TERRITORIO</span> <strong>SENZA SBOCCHI SUL MARE</strong>`;
                            else t11 = `Nomina 1 ${sT}`;
                            
                            if (td.reqArea) t11 += ` ${areaP}`;
                            if (td.reqInit) t11 += ` che inizia per <strong>${td.reqInit.toUpperCase()}</strong>`;
                            if (td.reqCapInit) t11 += (td.reqInit) ? ` e la cui capitale inizia per <strong>${td.reqCapInit.toUpperCase()}</strong>` : ` la cui capitale inizia per <strong>${td.reqCapInit.toUpperCase()}</strong>`;
                            
                            t11 += (td.reqInit || td.reqCapInit) ? `, la cui bandiera presenta la caratteristica: ` : ` la cui bandiera è caratterizzata da: `;
                            t11 += `<strong>${td.reqFormato.toUpperCase()}</strong>`;
                            
                            if (td.reqColor) t11 += ` e contiene ${artCol(td.reqColor)}`;
                            if (td.negColor) t11 += ` ma <span class='negative-constraint'>NON</span> contiene ${artCol(td.negColor)}`;
                            if (td.negInit) t11 += ` e il cui nome <span class='negative-constraint'>NON</span> inizia per la lettera <strong>${td.negInit.toUpperCase()}</strong>`;
                        } else {
                            if (td.reqGeo === 'isola') t11 = `Nomina ${sTI_p}`;
                            else if (td.reqGeo === 'costiera') t11 = `Nomina <span class='target-highlight'>${num} STATI CONTINENTALI</span> CON <strong>SBOCCO SUL MARE</strong> (Non insulari)`;
                            else if (td.reqGeo === 'marittima') t11 = `Nomina <span class='target-highlight'>${num} STATI O TERRITORI</span> CON <strong>SBOCCO SUL MARE</strong>`;
                            else if (td.reqGeo === 'interna') t11 = `Nomina <span class='target-highlight'>${num} STATI O TERRITORI</span> <strong>SENZA SBOCCHI SUL MARE</strong>`;
                            else t11 = `Nomina ${sT_p}`;
                            
                            if (td.reqArea) t11 += ` ${areaP}`;
                            if (td.reqInit) t11 += ` che iniziano per <strong>${td.reqInit.toUpperCase()}</strong>`;
                            if (td.reqCapInit) t11 += (td.reqInit) ? ` e le cui capitali iniziano per <strong>${td.reqCapInit.toUpperCase()}</strong>` : ` le cui capitali iniziano per <strong>${td.reqCapInit.toUpperCase()}</strong>`;
                            
                            t11 += (td.reqInit || td.reqCapInit) ? `, le cui bandiere presentano la caratteristica: ` : ` le cui bandiere sono caratterizzate da: `;
                            t11 += `<strong>${td.reqFormato.toUpperCase()}</strong>`;
                            
                            if (td.reqColor) t11 += ` e contengono ${artCol(td.reqColor)}`;
                            if (td.negColor) t11 += ` ma <span class='negative-constraint'>NON</span> contengono ${artCol(td.negColor)}`;
                            if (td.negInit) t11 += ` e i cui nomi <span class='negative-constraint'>NON</span> iniziano per la lettera <strong>${td.negInit.toUpperCase()}</strong>`;
                        }
                        finalQ = t11 + ".";
                        break;
                    case 12:
                        let t12 = "";
                        if (num === 1) {
                            t12 = td.f12AskCapital ? `Nomina 1 ${cS} di uno <strong>STATO</strong>` : `Nomina 1 ${sT}`;
                            if (td.reqArea) t12 += ` ${areaP}`;
                            if (td.reqInit) t12 += (td.f12AskCapital) ? ` il cui nome inizia per <strong>${td.reqInit.toUpperCase()}</strong>` : ` che inizia per <strong>${td.reqInit.toUpperCase()}</strong>`;
                            
                            t12 += `, la cui bandiera INCLUDE i colori ${unisci(td.f12Colors)}`;
                            
                            if (td.f12RequiresSymbol) t12 += ` e raffigura l'elemento grafico <strong>${td.f12RequiresSymbol.toUpperCase()}</strong>`;
                            if (td.negColor) t12 += ` ma <span class='negative-constraint'>NON</span> contiene ${artCol(td.negColor)}`;
                            if (td.negInit) t12 += (td.f12AskCapital) ? ` e il cui nome <span class='negative-constraint'>NON</span> inizia per <strong>${td.negInit.toUpperCase()}</strong>` : ` e il cui nome <span class='negative-constraint'>NON</span> inizia per <strong>${td.negInit.toUpperCase()}</strong>`;
                        } else {
                            t12 = td.f12AskCapital ? `Nomina ${cS_p} di altrettanti <strong>STATI</strong>` : `Nomina ${sT_p}`;
                            if (td.reqArea) t12 += ` ${areaP}`;
                            if (td.reqInit) t12 += (td.f12AskCapital) ? ` i cui nomi iniziano per <strong>${td.reqInit.toUpperCase()}</strong>` : ` che iniziano per <strong>${td.reqInit.toUpperCase()}</strong>`;
                            
                            t12 += `, le cui bandiere INCLUDONO i colori ${unisci(td.f12Colors)}`;
                            
                            if (td.f12RequiresSymbol) t12 += ` e raffigurano l'elemento grafico <strong>${td.f12RequiresSymbol.toUpperCase()}</strong>`;
                            if (td.negColor) t12 += ` ma <span class='negative-constraint'>NON</span> contengono ${artCol(td.negColor)}`;
                            if (td.negInit) t12 += (td.f12AskCapital) ? ` e i cui nomi <span class='negative-constraint'>NON</span> iniziano per <strong>${td.negInit.toUpperCase()}</strong>` : ` e i cui nomi <span class='negative-constraint'>NON</span> iniziano per <strong>${td.negInit.toUpperCase()}</strong>`;
                        }
                        finalQ = t12 + ".";
                        break;
		    case 13:
                        finalQ = "Seleziona la bandiera di <strong>" + td.targetNode.nome.toUpperCase() + "</strong>.";
                        break;
                }
                
                if (![0, 1, 9, 10].includes(format)) {
                    let punc = finalQ.slice(-1);
                    let base = finalQ.slice(0, -1);
                    
                    let extraNegs = [];
                    let isCap = (format === 6 || (format === 12 && td.f12AskCapital));
                    let sS = isCap ? "di uno Stato che" : "che";
                    let sP = isCap ? "di Stati che" : "che";
                    
                    if (td.negGeo) {
                        if (td.negGeo === 'isola') extraNegs.push(num === 1 ? `${sS} <span class='negative-constraint'>NON</span> sia <strong>INSULARE</strong>` : `${sP} <span class='negative-constraint'>NON</span> siano <strong>INSULARI</strong>`);
                        else if (td.negGeo === 'costiera') extraNegs.push(num === 1 ? `${sS} <span class='negative-constraint'>NON</span> sia <strong>CONTINENTALE COSTIERO</strong>` : `${sP} <span class='negative-constraint'>NON</span> siano <strong>CONTINENTALI COSTIERI</strong>`);
                        else if (td.negGeo === 'interna') extraNegs.push(num === 1 ? `${sS} abbia <strong>SBOCCHI SUL MARE</strong>` : `${sP} abbiano <strong>SBOCCHI SUL MARE</strong>`);
                    }
                    if (td.negArea) {
                        extraNegs.push(getPreposizioneAreaNegativa(td.negArea, num));
                    }
                    
                    if (extraNegs.length > 0) {
                        base += ", " + extraNegs.slice(0, -1).join(", ") + (extraNegs.length > 1 ? " e " : "") + extraNegs[extraNegs.length - 1];
                    }
                    return base + punc;
                }
                return finalQ;
            };

            // --- FIX ELEGANZA: RIMOZIONE VINCOLI POSITIVI INUTILI ---
            // Impedisce al motore di aggiungere condizioni che non riducono il bacino di soluzioni
            if ([3, 8, 11, 12].includes(td.format)) {
                let currentValidCount = getValidAnswersArray(td, currentLevel).length;
                
                let optionalKeys = [];
                if (td.format === 3) optionalKeys = ['reqColor', 'reqInit'];
                if (td.format === 8) optionalKeys = ['reqInit']; // reqGeo non si tocca (è il nucleo della domanda)
                if (td.format === 11) optionalKeys = ['reqColor', 'reqInit', 'reqCapInit', 'reqGeo']; 
                if (td.format === 12) optionalKeys = ['reqInit', 'f12RequiresSymbol'];
                
                // Vengono testati e rimossi uno a uno (l'area geografica è salvaguardata per sapore testuale)
                for (let key of optionalKeys) {
                    if (td[key]) {
                        let backup = td[key];
                        delete td[key]; // Prova a spegnere il vincolo
                        
                        let testValidCount = getValidAnswersArray(td, currentLevel).length;
                        
                        // Se togliendo il vincolo il numero di risposte resta identico, il vincolo non serviva.
                        if (testValidCount === currentValidCount) {
                            td.numVariables--; // Lo lascia eliminato e corregge il calcolo del tempo
                        } else {
                            td[key] = backup;  // Serviva a scremare! Lo riaccende.
                        }
                    }
                }
            }

	    let tempValid = getValidAnswersArray(td, currentLevel);
            
            let isMitragliatrice = (currentLevel === 4) || (currentLevel === 5 && customConfig.maxCombo > 2);
            let isCecchino = (currentLevel === 3) || (currentLevel === 5 && customConfig.maxCombo <= 2);
            
            let maxNegs = 0;
            let negProb = 0;
            if (currentLevel === 2 || currentLevel === 7) { maxNegs = 1; negProb = 0.40; } 
            else if (isCecchino || isMitragliatrice) { maxNegs = 2; negProb = 0.85; }
            
            td.negBorders = []; 
            
            let allowSmartNeg = lvlCheckNeg;
            
            // FIX PALETTO INVISIBILE: Disabilita i vincoli negativi per domande dirette, confini e multi-variabili visive
            if ([0, 1, 9, 10, 11, 12].includes(td.format)) allowSmartNeg = false;
            
            if (tempValid.length > 1 && allowSmartNeg && !td.disableSmartNeg && Math.random() < negProb) {
                let possibleNegColors = new Set();
                let possibleNegInits = new Set();
                let possibleNegBorders = new Set();
                let possibleNegAreas = new Set();
                let possibleNegGeos = new Set();

                let targetColors = [...td.targetNode.colori_base, ...td.targetNode.colori_emblema];
                let targetInit = td.targetNode.nome.charAt(0).toUpperCase();
                let targetBorders = td.targetNode.confini;
                let targetNameLower = td.targetNode.nome.toLowerCase();

                let otherCountries = getAnswerPool(currentLevel).filter(c => {
                    let isMatch = false;
                    let capStr = c.capitale ? capitalize(c.capitale) + " (" + capitalize(c.nome) + ")" : "";
                    let nomStr = capitalize(c.nome);
                    if (tempValid.includes(nomStr) || tempValid.includes(capStr)) {
                        if (c.sigla !== td.targetNode.sigla) isMatch = true;
                    }
                    return isMatch;
                });

                otherCountries.forEach(c => {
                    if (td.format === 3 || td.format === 8 || td.format === 11 || td.format === 12) {
                        let colsToCheck = [...c.colori_base, ...c.colori_emblema];
                        colsToCheck.forEach(col => { if (!targetColors.includes(col)) possibleNegColors.add(col); });
                    }
                    if (td.format === 11 || td.format === 12) {
                        let cInit = c.nome.charAt(0).toUpperCase();
                        if (cInit !== targetInit) possibleNegInits.add(cInit);
                    }
                    if (td.format === 4) {
                        c.confini.forEach(b => {
                            if (b !== 'mare' && !targetBorders.includes(b) && b !== targetNameLower) possibleNegBorders.add(b);
                        });
                    }
                    
                    let diffAreas = c.aree.filter(a => !td.targetNode.aree.includes(a));
                    if (diffAreas.length > 0) possibleNegAreas.add(diffAreas[Math.floor(Math.random() * diffAreas.length)]);
                    
                    if (!td.reqGeo && c.tipoGeo !== td.targetNode.tipoGeo) {
                        possibleNegGeos.add(c.tipoGeo);
                    }
                });

                let negOptions = [];
                possibleNegColors.forEach(c => negOptions.push({type: 'color', val: c}));
                possibleNegInits.forEach(i => negOptions.push({type: 'init', val: i}));
                possibleNegBorders.forEach(b => negOptions.push({type: 'border', val: b}));
                possibleNegAreas.forEach(a => negOptions.push({type: 'area', val: a}));
                possibleNegGeos.forEach(g => negOptions.push({type: 'geo', val: g}));

                if (negOptions.length > 0) {
                    negOptions.sort(() => 0.5 - Math.random());
                    
                    let appliedNegs = 0;
                    let usedTypes = new Set();
                    
                    for (let opt of negOptions) {
                        if (tempValid.length === 1) break; 
                        if (appliedNegs >= maxNegs) break;
                        if (usedTypes.has(opt.type) && opt.type !== 'border') continue;
                        if (opt.type === 'border' && td.negBorders.length >= (currentLevel >= 3 ? 2 : 1)) continue;

                        let backupVal = null;
                        if (opt.type === 'color') { backupVal = td.negColor; td.negColor = opt.val; }
                        else if (opt.type === 'init') { backupVal = td.negInit; td.negInit = opt.val; }
                        else if (opt.type === 'area') { backupVal = td.negArea; td.negArea = opt.val; }
                        else if (opt.type === 'geo') { backupVal = td.negGeo; td.negGeo = opt.val; }
                        else if (opt.type === 'border') td.negBorders.push(opt.val);

                        td.numVariables++;
                        let testValid = getValidAnswersArray(td, currentLevel);
                        
                        let rollback = false;
                        if (testValid.length === 0) rollback = true; 
                        else if (testValid.length === tempValid.length) rollback = true; 
                        else if (isMitragliatrice && testValid.length < 6) rollback = true; 
                        
                        if (rollback) {
                            if (opt.type === 'color') td.negColor = backupVal;
                            else if (opt.type === 'init') td.negInit = backupVal;
                            else if (opt.type === 'area') td.negArea = backupVal;
                            else if (opt.type === 'geo') td.negGeo = backupVal;
                            else if (opt.type === 'border') td.negBorders.pop();
                            td.numVariables--;
                        } else {
                            appliedNegs++;
                            usedTypes.add(opt.type);
                            tempValid = testValid;
                        }
                    }
                }
            }

            if (currentLevel >= 3 && currentLevel !== 7 && ![0, 1, 9, 10].includes(td.format) && td.numVariables < 2) {
                return generateQuestion(); 
            }

            if (tempValid.length === 0) return generateQuestion(); 
            
            getValidAnswersArray(td, currentLevel);

            let typeableSet = new Set();
            let isCapRequired = td.format === 0 || td.format === 6 || td.format === 10 || (td.format === 12 && td.f12AskCapital);
            
            td.validSiglas.forEach(s => {
                let node = globalDb.find(n => n.sigla === s);
                if (node) {
                    if (isCapRequired && node.capitale) {
                        typeableSet.add(normalizzaTesto(node.capitale));
                    } else {
                        typeableSet.add(normalizzaTesto(node.nome));
                    }
                }
            });

            td.maxPossible = typeableSet.size; // RESTA GLOBALE: Salva il calcolo dei punti (es. 5 confini)

            td.validAnswersCache = tempValid;
            td.numReq = 1;

            if (currentLevel === 4 || currentLevel === 5) {
                let limitCombo = (currentLevel === 5) ? customConfig.maxCombo : 5;
                if ([0, 1, 9, 10].includes(format) && !td.isComboInception) {
                    td.numReq = 1; 
                } else {
                    let localTypeableSet = new Set();
                    td.validSiglas.forEach(s => {
                        let node = levelDb.find(n => n.sigla === s);
                        if (node) {
                            // COMPATTAZIONE ESTREMA: rimuove tutti gli spazi.
                            // Così "Basse-Terre" e "Basseterre" diventano un solo bersaglio!
                            if (isCapRequired && node.capitale) {
                                localTypeableSet.add(normalizzaTesto(node.capitale).replace(/\s/g, ''));
                            } else {
                                localTypeableSet.add(normalizzaTesto(node.nome).replace(/\s/g, ''));
                            }
                        }
                    });
                    
                    let maxUniche = localTypeableSet.size;
                    if (maxUniche === 0) maxUniche = 1; 
                    
                    let maxR = Math.min(limitCombo, maxUniche); 
                    td.numReq = Math.floor(Math.random() * maxR) + 1;
                }
            }

            td.questionText = td.buildQuestionText(td.numReq);
            return td;
        }

	function getAnswerPool(level) {
            if (level !== 5) return globalDb;
            return globalDb.filter(c => {
                let cl = c.aree.join(" ").toLowerCase();
                let isAm = cl.includes('nord america') || cl.includes('sud america') || cl.includes('america centrale') || cl.includes('caraibi');
                let match = false;
                if(customConfig.continenti.includes('europa') && cl.includes('europa')) match = true;
                if(customConfig.continenti.includes('asia') && cl.includes('asia')) match = true;
                if(customConfig.continenti.includes('africa') && cl.includes('africa')) match = true;
                if(customConfig.continenti.includes('oceania') && cl.includes('oceania')) match = true;
                if(customConfig.continenti.includes('americhe') && isAm) match = true;
                return match;
            });
        }

	function getValidAnswersArray(td, level) {
            let validList = [];
            td.validSiglas = [];
            
            const checkInitAny = (country, req) => {
                if (!req) return true;
                let pulito = country.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
                return pulito.startsWith(req.toLowerCase());
            };
            
            const checkCapInitAny = (country, req) => {
                if (!req) return true;
                if (!country.capitale) return false;
                let pulito = country.capitale.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
                return pulito.startsWith(req.toLowerCase());
            };

            for (let country of getAnswerPool(level)) {
                let match = false;
                
                if (td.negColor && (country.colori_base.includes(td.negColor) || country.colori_emblema.includes(td.negColor))) continue;
                
                if (td.negBorders && td.negBorders.length > 0) {
                    let hasNegBorder = false;
                    let cNames = [country.nome.toLowerCase(), ...country.alias_paese_ufficiali];
                    for (let nb of td.negBorders) {
                        if (country.confini.includes(nb) || cNames.includes(nb)) { hasNegBorder = true; break; }
                    }
                    if (hasNegBorder) continue;
                }
                
                if (td.negArea && country.aree.includes(td.negArea)) continue;
                if (td.negGeo && country.tipoGeo === td.negGeo) continue;
                
                if (td.negInit) {
                    if (checkInitAny(country, td.negInit)) continue;
                }

                if (td.isComboInception) {
                    let targetConfini = td.targetNode.confini;
                    let m = false;
                    let countryNames = [country.nome.toLowerCase(), ...country.alias_paese_ufficiali];
                    for (let name of countryNames) {
                        if (targetConfini.includes(name)) { m = true; break; }
                    }
                    if (m && country.indipendente) {
                        let hasCap = (td.format === 0 || td.format === 10);
                        if (!hasCap || country.capitale) {
                            match = true; 
                        }
                    }
                } else {
                    if (td.format === 0) { if (country.sigla === td.targetNode.sigla) match = true; }
                    else if (td.format === 1) { if (country.capitale && normalizzaTesto(country.capitale) === normalizzaTesto(td.targetNode.capitale) && !isDoppelganger(country.capitale, td.targetNode.capitale)) match = true; }
                    else if (td.format === 2) {
                        let cBaseRichiesti = td.targetNode.colori_base;
                        if (td.f2RequiresSymbol) {
                            let colReq = td.f2Color || cBaseRichiesti[0];
                            if (country.colori_base.includes(colReq) && country.simboli.includes(td.f2RequiresSymbol)) match = true;
                        } else {
                            if ([...country.colori_base].sort().join(',') === [...cBaseRichiesti].sort().join(',')) match = true;
                        }
                    }
                    else if (td.format === 3) {
                        let m = false;
                        if (td.isColoreEmblema) { if (country.colori_emblema.includes(td.elemScelto)) m = true; } 
                        else { if (country.simboli.includes(td.elemScelto)) m = true; }
                        if (m && td.reqArea && !country.aree.includes(td.reqArea)) m = false;
                        
                        if (m && td.reqColor) {
                            let hasColor = country.colori_base.includes(td.reqColor) || country.colori_emblema.includes(td.reqColor);
                            if (!hasColor) m = false;
                        }
                        
                        if (m && td.reqInit) {
                            if(!checkInitAny(country, td.reqInit)) m = false;
                        }

                        // --- FILTRO COLORI DI BASE ---
                        if (m && td.exactBaseColors && country.colori_base.length !== td.exactBaseColors) m = false;
                        if (m && td.minBaseColors && country.colori_base.length < td.minBaseColors) m = false;

                        if (m) match = true;
                    }

                    else if (td.format === 4) {
                        if (country.confini.includes(td.reqConf1) && country.confini.includes(td.reqConf2) && country.indipendente) match = true;
                    }
                    else if (td.format === 5) {
                        if (country.confini.length === td.targetNode.confini.length && country.indipendente) {
                            if (!td.reqArea || country.aree.includes(td.reqArea)) match = true;
                        }
                    }
                    else if (td.format === 6) {
                        let capPaese = country.capitale ? country.capitale.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : "";
                        if (capPaese && country.aree.includes(td.selectedArea)) {
                            let textMatch = false;
                            if (td.varEnigmistica === 0 && capPaese.startsWith(td.reqCapInit.toLowerCase())) textMatch = true;
                            if (td.varEnigmistica === 1 && capPaese.endsWith(td.reqCapFin.toLowerCase())) textMatch = true;
                            if (td.varEnigmistica === 2 && capPaese.startsWith(td.reqCapInit.toLowerCase()) && capPaese.endsWith(td.reqCapFin.toLowerCase())) textMatch = true;
                            if (textMatch) match = true;
                        }
                    }
                    else if (td.format === 7) {
                        if (country.confini.includes(td.targetNode.confini[0]) && country.indipendente) match = true;
                    }
                    else if (td.format === 8) {
                        let geoMatch = false;
                        if (td.reqGeo === 'marittima') {
                            if (country.tipoGeo === 'isola' || country.tipoGeo === 'costiera') geoMatch = true;
                        } else {
                            if (country.tipoGeo === td.reqGeo) geoMatch = true;
                        }
                        if (geoMatch) {
                            let ok = true;
                            if (td.reqArea && !country.aree.includes(td.reqArea)) ok = false;
                            if (td.reqInit) {
                                if(!checkInitAny(country, td.reqInit)) ok = false;
                            }
                            if (ok) match = true;
                        }
                    }
                    else if (td.format === 9 || td.format === 10 || td.format === 13) {
                        if (country.sigla === td.targetNode.sigla) match = true;
                    }
                    else if (td.format === 11) {
                        if (country.formati_bandiera.includes(td.reqFormato)) {
                            let m = true;
                            if (td.reqArea && !country.aree.includes(td.reqArea)) m = false;
                            if (td.reqGeo) {
                                if (td.reqGeo === 'marittima') {
                                    if (country.tipoGeo !== 'isola' && country.tipoGeo !== 'costiera') m = false;
                                } else {
                                    if (country.tipoGeo !== td.reqGeo) m = false;
                                }
                            }
                            
                            if (td.reqColor) {
                                let hasColor = country.colori_base.includes(td.reqColor) || country.colori_emblema.includes(td.reqColor);
                                if (!hasColor) m = false;
                            }
                            
                            if (td.reqCapInit) {
                                if(!checkCapInitAny(country, td.reqCapInit)) m = false;
                            }
                            if (td.reqInit) {
                                if(!checkInitAny(country, td.reqInit)) m = false;
                            }
                            if (m) match = true;
                        }
                    }
                    else if (td.format === 12) {
                        let allCountryColors = [...country.colori_base, ...country.colori_emblema];
                        let hasAllColors = td.f12Colors.every(col => allCountryColors.includes(col));
                        if (hasAllColors) {
                            let m = true;
                            if (td.reqArea && !country.aree.includes(td.reqArea)) m = false;
                            if (td.f12RequiresSymbol && !country.simboli.includes(td.f12RequiresSymbol)) m = false;
                            if (td.reqInit) {
                                if(!checkInitAny(country, td.reqInit)) m = false;
                            }
                            if (td.f12AskCapital && !country.capitale) m = false;
                            
                            if (m) match = true;
                        }
                    }
                }

                                if (match) {
                    td.validSiglas.push(country.sigla);
                    
                    let dName = capitalize(country.nome);
                    if (td.reqInit && !country.nome.toLowerCase().startsWith(td.reqInit.toLowerCase())) {
                        let offAlias = country.alias_paese_ufficiali.find(a => a.toLowerCase().startsWith(td.reqInit.toLowerCase()));
                        if (offAlias) dName = capitalize(offAlias);
                    }

                    // --- INIZIO FIX ASTERISCHI E NOMI UFFICIALI ---
                    dName = dName.replace(/\*/g, '').trim();
                    
                    if (td.format === 0 || td.format === 10 || td.format === 6 || (td.format === 12 && td.f12AskCapital)) {
                        let cName = capitalize(country.capitale);
                        
                        let officialFailsConstraint = false;
                        if (td.reqCapInit || td.reqCapFin) {
                            let cnLower = country.capitale ? country.capitale.toLowerCase() : "";
                            let starts = td.reqCapInit ? cnLower.startsWith(td.reqCapInit.toLowerCase()) : true;
                            let ends = td.reqCapFin ? cnLower.endsWith(td.reqCapFin.toLowerCase()) : true;
                            if (!(starts && ends)) officialFailsConstraint = true;
                        }
                        
                        if (officialFailsConstraint && country.alias_capitale_ufficiali) {
                            let offCapAlias = country.alias_capitale_ufficiali.find(c => {
                                let cLow = c.toLowerCase();
                                let s = td.reqCapInit ? cLow.startsWith(td.reqCapInit.toLowerCase()) : true;
                                let e = td.reqCapFin ? cLow.endsWith(td.reqCapFin.toLowerCase()) : true;
                                return s && e;
                            });
                            if (offCapAlias) cName = capitalize(offCapAlias);
                        }
                        
                        cName = cName.replace(/\*/g, '');
                        validList.push(cName + " (" + dName + ")");
                    } else {
                        validList.push(dName);
                    }
                    // --- FINE FIX ---
                }
            }
            return validList;
        }

        function checkSingleAnswer(inputStr, td, level) {
            let bestMatch = null;
            let globalMinDist = 999;
            let bestMatchNameStr = "";
            let bestMatchCapitalStr = "";

            let searchPool = globalDb;
            
            // --- FIX LIVELLO 0: Restringe il bacino SOLO alle 3 nazioni dei bottoni ---
            if (level === 0 && td.sigleOpzioniL0) {
                searchPool = globalDb.filter(c => td.sigleOpzioniL0.includes(c.sigla));
            } else {
                // Motore Standard per gli altri livelli
                searchPool = (td.format === 4 || td.format === 7 || td.isComboInception) ? globalDb : getAnswerPool(level);
            }
            
            for (let country of searchPool) {
                if (td.negColor && (country.colori_base.includes(td.negColor) || country.colori_emblema.includes(td.negColor))) continue;
                
                if (td.negBorders && td.negBorders.length > 0) {
                    let hasNegBorder = false;
                    let cNames = [country.nome.toLowerCase(), ...country.alias_paese_ufficiali];
                    for (let nb of td.negBorders) {
                        if (country.confini.includes(nb) || cNames.includes(nb)) { hasNegBorder = true; break; }
                    }
                    if (hasNegBorder) continue;
                }
                
                if (td.negArea && country.aree.includes(td.negArea)) continue;
                if (td.negGeo && country.tipoGeo === td.negGeo) continue;
                
                if (td.negInit) {
                    let cNamesOff = [country.nome.toLowerCase(), ...country.alias_paese_ufficiali];
                    if (cNamesOff.some(n => n.startsWith(td.negInit.toLowerCase()))) continue;
                }

                let validNames = [country.nome.toLowerCase(), ...country.alias_paese];
                let validCapitals = country.capitale ? [country.capitale.toLowerCase(), ...country.alias_capitale] : [];
                
                let nameMatch = false;
                let nameDist = 999;
                let matchedNameStr = "";
                for(let n of validNames) {
                    if (isDoppelganger(inputStr, n)) continue;
                    let d = levenshteinDistance(inputStr, n);
                    if (d <= getLevenshteinTolerance(n, level)) {
                        nameMatch = true;
                        if(d < nameDist) {
                            nameDist = d;
                            matchedNameStr = n;
                        }
                    }
                }

                let capitalMatch = false;
                let capDist = 999;
                let matchedCapitalStr = "";
                for(let c of validCapitals) {
                    if (isDoppelganger(inputStr, c)) continue;
                    let d = levenshteinDistance(inputStr, c);
                    if (d <= getLevenshteinTolerance(c, level)) {
                        capitalMatch = true;
                        if(d < capDist) {
                            capDist = d;
                            matchedCapitalStr = c;
                        }
                    }
                }

                let match = false;
                let relevantDist = 999;

                if (td.isComboInception) {
                    let targetConfini = td.targetNode.confini;
                    let cNames = [country.nome.toLowerCase(), ...country.alias_paese_ufficiali];
                    let isBordering = cNames.some(n => targetConfini.includes(n));
                    
                    if (isBordering && country.indipendente) {
                        if (td.format === 0 || td.format === 10) {
                            if (capitalMatch && country.capitale) { match = true; relevantDist = capDist; }
                        } else if (td.format === 1 || td.format === 9) {
                            if (nameMatch) { match = true; relevantDist = nameDist; }
                        }
                    }
                } else {
                    if (td.format === 0 && capitalMatch && country.sigla === td.targetNode.sigla) { match = true; relevantDist = capDist; }
                    else if (td.format === 1 && nameMatch && country.capitale && normalizzaTesto(country.capitale) === normalizzaTesto(td.targetNode.capitale) && !isDoppelganger(country.capitale, td.targetNode.capitale)) { match = true; relevantDist = nameDist; }
                    else if (td.format === 2) {
                        let cBaseRichiesti = td.targetNode.colori_base;
                        if (td.f2RequiresSymbol) {
                            let colReq = td.f2Color || cBaseRichiesti[0];
                            if (country.colori_base.includes(colReq) && country.simboli.includes(td.f2RequiresSymbol) && nameMatch) { match = true; relevantDist = nameDist; }
                        } else {
                            if ([...country.colori_base].sort().join(',') === [...cBaseRichiesti].sort().join(',')) {
                                if (nameMatch) { match = true; relevantDist = nameDist; }
                            }
                        }
                    }
                    else if (td.format === 3) {
                        let m = false;
                        if (td.isColoreEmblema) { if (country.colori_emblema.includes(td.elemScelto)) m = true; }
                        else { if (country.simboli.includes(td.elemScelto)) m = true; }
                        if (m && td.reqArea && !country.aree.includes(td.reqArea)) m = false;
                        
                        if (m && td.reqColor) {
                            let hasColor = country.colori_base.includes(td.reqColor) || country.colori_emblema.includes(td.reqColor);
                            if (!hasColor) m = false;
                        }
                        
                        if (m && td.reqInit) {
                            if(!checkInit(country, matchedNameStr, td.reqInit)) m = false;
                        }

                        // --- FILTRO COLORI DI BASE ---
                        if (m && td.exactBaseColors && country.colori_base.length !== td.exactBaseColors) m = false;
                        if (m && td.minBaseColors && country.colori_base.length < td.minBaseColors) m = false;

                        if (m && nameMatch) { match = true; relevantDist = nameDist; }
                    }
                    else if (td.format === 4) {
                        if (country.confini.includes(td.reqConf1) && country.confini.includes(td.reqConf2) && country.indipendente && nameMatch) { match = true; relevantDist = nameDist; }
                    }
                    else if (td.format === 5) {
                        if (country.confini.length === td.targetNode.confini.length && country.indipendente && nameMatch) {
                            if (!td.reqArea || country.aree.includes(td.reqArea)) { match = true; relevantDist = nameDist; }
                        }
                    }
                    else if (td.format === 6) {
                        let capPaese = country.capitale ? country.capitale.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : "";
                        if (capPaese && country.aree.includes(td.selectedArea) && capitalMatch) {
                            let textMatch = false;
                            let stringToTest = capPaese;
                            
                            let matchedClean = matchedCapitalStr.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
                            let aliasCleanList = country.alias_capitale_ufficiali.map(a => a.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
                            
                            if (!stringToTest.startsWith(td.reqCapInit.toLowerCase()) && aliasCleanList.includes(matchedClean)) {
                                stringToTest = matchedClean;
                            }

                            if (td.varEnigmistica === 0 && stringToTest.startsWith(td.reqCapInit.toLowerCase())) textMatch = true;
                            if (td.varEnigmistica === 1 && stringToTest.endsWith(td.reqCapFin.toLowerCase())) textMatch = true;
                            if (td.varEnigmistica === 2 && stringToTest.startsWith(td.reqCapInit.toLowerCase()) && stringToTest.endsWith(td.reqCapFin.toLowerCase())) textMatch = true;
                            
                            if (textMatch) { match = true; relevantDist = capDist; }
                        }
                    }
                    else if (td.format === 7) {
                        if (country.confini.includes(td.targetNode.confini[0]) && country.indipendente && nameMatch) { 
                            match = true; relevantDist = nameDist; 
                        }
                    }
                    else if (td.format === 8) {
                        let geoMatch = false;
                        if (td.reqGeo === 'marittima') {
                            if (country.tipoGeo === 'isola' || country.tipoGeo === 'costiera') geoMatch = true;
                        } else {
                            if (country.tipoGeo === td.reqGeo) geoMatch = true;
                        }
                        if (geoMatch && nameMatch) {
                            let ok = true;
                            if (td.reqArea && !country.aree.includes(td.reqArea)) ok = false;
                            if (td.reqInit) {
                                if(!checkInit(country, matchedNameStr, td.reqInit)) ok = false;
                            }
                            if (ok) { match = true; relevantDist = nameDist; }
                        }
                    }
                    else if (td.format === 9 || td.format === 13) {
                        if (nameMatch && country.sigla === td.targetNode.sigla) { match = true; relevantDist = nameDist; }
                    } 
                    else if (td.format === 10) {
                        if (capitalMatch && country.sigla === td.targetNode.sigla) { match = true; relevantDist = capDist; }
                    }
                    else if (td.format === 11) {
                        if (country.formati_bandiera.includes(td.reqFormato) && nameMatch) {
                            let m = true;
                            if (td.reqArea && !country.aree.includes(td.reqArea)) m = false;
                            if (td.reqGeo) {
                                if (td.reqGeo === 'marittima') {
                                    if (country.tipoGeo !== 'isola' && country.tipoGeo !== 'costiera') m = false;
                                } else {
                                    if (country.tipoGeo !== td.reqGeo) m = false;
                                }
                            }
                            
                            if (td.reqColor) {
                                let hasColor = country.colori_base.includes(td.reqColor) || country.colori_emblema.includes(td.reqColor);
                                if (!hasColor) m = false;
                            }
                            
                            if (td.reqCapInit) {
                                if(!checkCapInit(country, matchedCapitalStr, td.reqCapInit)) m = false;
                            }
                            
                            if (td.reqInit) {
                                if(!checkInit(country, matchedNameStr, td.reqInit)) m = false;
                            }
                            if (m) { match = true; relevantDist = nameDist; }
                        }
                    }
                    else if (td.format === 12) {
                        let allCountryColors = [...country.colori_base, ...country.colori_emblema];
                        let hasAllColors = td.f12Colors.every(col => allCountryColors.includes(col));
                        if (hasAllColors) {
                            let m = true;
                            if (td.reqArea && !country.aree.includes(td.reqArea)) m = false;
                            if (td.f12RequiresSymbol && !country.simboli.includes(td.f12RequiresSymbol)) m = false;
                            if (td.reqInit) {
                                if(!checkInit(country, matchedNameStr, td.reqInit)) m = false;
                            }
                            if (td.f12AskCapital && !country.capitale) m = false;
                            
                            if (td.f12AskCapital) {
                                if (m && capitalMatch) { match = true; relevantDist = capDist; }
                            } else {
                                if (m && nameMatch) { match = true; relevantDist = nameDist; }
                            }
                        }
                    }
                }

                if (match) {
                    if (relevantDist === 0) return { isCorrect: true, matchedCountry: country, matchedNameStr: matchedNameStr, matchedCapitalStr: matchedCapitalStr };
                    if (relevantDist < globalMinDist) {
                        globalMinDist = relevantDist;
                        bestMatch = country;
                        bestMatchNameStr = matchedNameStr;
                        bestMatchCapitalStr = matchedCapitalStr;
                    }
                }
            }
            
            if (bestMatch) return { isCorrect: true, matchedCountry: bestMatch, matchedNameStr: bestMatchNameStr, matchedCapitalStr: bestMatchCapitalStr };
            return { isCorrect: false, matchedCountry: null };
        }

        function startTimerSandboxOrL4(calculatedTime) {
            timerState = "reading";
            activeTimeTotal = calculatedTime;
            activeTimeLeft = calculatedTime;
            
            timerContainer.style.display = "block";
            timerBar.style.transition = "none";
            timerBar.style.width = "100%";
            
            clearTimeout(readingTimeout);
            clearInterval(mainTimerInterval);
            
            if (voiceModeActive) {
                timerBar.style.backgroundColor = "#2196f3"; 
                timerStatus.innerText = "ASCOLTA LA DOMANDA...";
                // Il timer partirà solo quando la voce avrà finito
            } else if (currentLevel === 6) {
                activateMainTimer();
            } else {
                timerBar.style.backgroundColor = "#2196f3"; 
                timerStatus.innerText = "TREGUA LETTURA (5s)";
                readingTimeout = setTimeout(() => {
                    if(timerState === "reading") activateMainTimer();
                }, 5000);
            }
        }

        function activateMainTimer() {
            if(timerState === "active") return;
            timerState = "active";
            clearTimeout(readingTimeout);
            window.lastVibeSecond = null;
            
            timerBar.style.backgroundColor = "#4caf50";
            
            // Personalizziamo la scritta per renderla più ansiogena
            if (currentLevel === 6) {
                timerStatus.innerText = `MORTE IMPROVVISA! (10s)`;
            } else {
                timerStatus.innerText = `TEMPO CALCOLATO: ${activeTimeTotal}s`;
            }
            
            let lastUpdate = Date.now();
            mainTimerInterval = setInterval(() => {
                let now = Date.now();
                let dt = (now - lastUpdate) / 1000;
                lastUpdate = now;
                activeTimeLeft -= dt;

                if (activeTimeLeft <= 0) {
                    activeTimeLeft = 0;
                    stopTimer();
                    timerBar.style.width = "0%";
                    
                    // FIX: Capisce se sei in una Combo o in una Morte Improvvisa
                    let isMulti = (currentLevel === 4 || (currentLevel === 5 && currentTurnData.numReq > 1) || (currentLevel === 8 && currentTurnData.numReq > 1));
                    if (isMulti) {
                        eseguiValidazioneMultipla(true); 
                    } else {
                        failStandard(""); // Ti uccide "normalmente" se scade il tempo
                    }
                } else {
                    let pct = (activeTimeLeft / activeTimeTotal) * 100;
                    timerBar.style.width = pct + "%";
                    if (pct < 25) {
                        timerBar.style.backgroundColor = "#f44336";
                        let currentSecondInt = Math.ceil(activeTimeLeft);
                        if (window.lastVibeSecond !== currentSecondInt) {
                            window.lastVibeSecond = currentSecondInt;
                            // FIX: Nessun suono o vibrazione al Livello 6 per non coprire la voce
                            if (currentLevel !== 6) {
                                triggerVibration([40, 60, 40]);
                                playSound("battito");
                            }
                        }
                    } else if (pct < 50) {
                        timerBar.style.backgroundColor = "#ff9800"; 
                    } 
                }
            }, 50);
        }

        function stopTimer() {
            timerState = "stopped";
            clearTimeout(readingTimeout);
            clearInterval(mainTimerInterval);
            timerContainer.style.display = "none";
        }

        inputEl.addEventListener("input", function() {
            if ((currentLevel === 4 || (currentLevel === 5 && customConfig.timer)) && timerState === "reading") activateMainTimer();
        });

        function aggiornaComboUI() {
            let isMulti = (currentLevel === 4 || (currentLevel === 5 && currentTurnData.numReq > 1) || (currentLevel === 8 && currentTurnData.numReq > 1));
            if (!isMulti || currentTurnData.numReq === 1) {
                comboTracker.style.display = "none";
                return;
            }
            
            comboTracker.style.display = "flex";
            comboTracker.style.flexDirection = "column";
            comboTracker.style.alignItems = "center";
            comboTracker.style.gap = "10px";

            if (comboInserted.length === 0) {
                comboTracker.innerHTML = `<div>Inserisci la prima risposta...</div>`;
            } else {
                let htmlStr = `<div>Trovate (${comboInserted.length}/${currentTurnData.numReq}):</div>`;
                htmlStr += `<div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap; margin-top:5px;">`;
                
                comboInserted.forEach(ans => {
                    let pulitoStr = ans.toLowerCase().trim();
                    let existMatch = findCountryByInput(pulitoStr, currentLevel);
                    
                    if (existMatch) {
                        // FIX: Calcola l'effettiva intenzione dell'utente basata sulla distanza di Levenshtein
                        let nameDist = 999;
                        [existMatch.nome.toLowerCase(), ...existMatch.alias_paese].forEach(n => {
                            if (typeof isDoppelganger !== 'undefined' && isDoppelganger(pulitoStr, n)) return;
                            let d = levenshteinDistance(pulitoStr, n);
                            if (d <= getLevenshteinTolerance(n, currentLevel) && d < nameDist) nameDist = d;
                        });
                        
                        let capDist = 999;
                        if (existMatch.capitale) {
                            [existMatch.capitale.toLowerCase(), ...existMatch.alias_capitale].forEach(c => {
                                if (typeof isDoppelganger !== 'undefined' && isDoppelganger(pulitoStr, c)) return;
                                let d = levenshteinDistance(pulitoStr, c);
                                if (d <= getLevenshteinTolerance(c, currentLevel) && d < capDist) capDist = d;
                            });
                        }
                        
                        // Mostra esattamente quello a cui l'utente si è avvicinato di più
                        let correctText = (capDist < nameDist && existMatch.capitale) ? existMatch.capitale : existMatch.nome;
                        correctText = correctText.replace(/\*/g, '').toUpperCase();

                        htmlStr += `<div style="display:flex; flex-direction:column; align-items:center; background:#1a1a1a; padding:6px; border-radius:6px; border:1px solid #444; width:65px; height:70px; justify-content:flex-end;">
                            <div style="flex-grow:1; display:flex; align-items:center; justify-content:center; width:100%;">
                                <img src="GIF/${existMatch.sigla.toLowerCase()}.jpg" onclick="window.openFlagModal(this.src)" style="max-width:45px; max-height:35px; border-radius:3px; box-shadow:0 2px 4px rgba(0,0,0,0.5); cursor:pointer;" onerror="this.style.display='none'">
                            </div>
                            <span style="font-size:10px; color:#ffd700; font-weight:bold; letter-spacing:0.5px; text-align:center; width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:4px;">${correctText}</span>
                        </div>`;
                    } else {
                        htmlStr += `<div style="display:flex; flex-direction:column; align-items:center; background:#1a1a1a; padding:6px; border-radius:6px; border:1px solid #444; width:65px; height:70px; justify-content:flex-end;">
                            <div style="flex-grow:1; display:flex; align-items:center; justify-content:center; width:100%; color:#888; font-size:20px;">❓</div>
                            <span style="font-size:10px; color:#ffd700; font-weight:bold; letter-spacing:0.5px; text-align:center; width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:4px;">${ans.toUpperCase()}</span>
                        </div>`;
                    }
                });
                
                htmlStr += `</div>`;
                comboTracker.innerHTML = htmlStr;
            }
        }

        function nextTurnMulti() {
            clearTimeout(actionTimeout);
            window.isTransitioning = false; // SBLOCCA LUCCHETTO
            if (window.pendingVictory) {
                window.pendingVictory = false;
                inputEl.classList.remove("correct-flash", "warning-flash");
                inputEl.value = "";
                popolaGameOver(true);
                return;
            }
            if (window.pendingDefeat) {
                window.pendingDefeat = false;
                inputEl.classList.remove("shake", "wrong-flash");
                errPanel.style.display = "none";
                popolaGameOver(false);
                return;
            }

            inputEl.classList.remove("correct-flash", "wrong-flash", "shake", "warning-flash");
            inputEl.value = "";
            inputEl.disabled = false;
            
            eventBadge.style.display = "none";
            eventBadge.innerHTML = "";
            eventBadge.style.backgroundColor = "#2a2a2a";
            eventBadge.style.color = "#fff";
            
            errPanel.style.display = "none";
            nextBtn.style.display = "none";
            submitBtn.style.display = "block";
            submitBtn.disabled = false;
            playTurn();

	setTimeout(() => {
            // Apre la tastiera per i L0-L5 manuali e per il L6. Mai nel L7 o col microfono acceso.
            if (currentLevel === 6 || (!voiceModeActive && currentLevel <= 5)) {
                inputEl.focus();
                inputEl.click();
            }
        }, 100);
    }

        function surrenderTurn() {
	    window.isTransitioning = true;
            clearTimeout(actionTimeout);
            if (inputEl.disabled && errPanel.style.display === "flex") return; 
    
    triggerVibration([100, 50, 100]);
    let surrTime = ((Date.now() - turnStartTime) / 1000).toFixed(1);
    debugGameLog += `-> ESITO [${surrTime}s] [0pti]: 🏳️ RESA\n\n`;
    
    if (currentLevel === 4 || currentLevel === 6 || (currentLevel === 5 && customConfig.timer)) stopTimer();
    
    vite--;
    currentStreak = 0;
    aggiornaUI();
    
    let isMulti = (currentLevel === 4 || (currentLevel === 5 && currentTurnData.numReq > 1) || (currentLevel === 8 && currentTurnData.numReq > 1));
    let insertedStr = isMulti && comboInserted.length > 0 ? " (Trovate: " + comboInserted.map(s => s.toUpperCase()).join(", ") + ")" : "";
    
    let domPulita = currentTurnData.questionText.replace(/<[^>]*>?/gm, ''); 
    let stringaSoluzioni = currentTurnData.validAnswersCache.join(", ");
    erroriCommessi.push({ 
        q: domPulita, 
        wrong: "🏳️ TI SEI ARRESO" + insertedStr, 
        correct: "Risposte valide: " + stringaSoluzioni 
    });

gestisciDebito(false);

    inputEl.value = "";
    inputEl.disabled = true;
    submitBtn.style.display = "none";
    surrenderBtn.style.display = "none";
    comboTracker.style.display = "none";

    errTitle.innerText = "🏳️ RESA!";
    errText.innerText = "Le risposte corrette erano: " + stringaSoluzioni;
    errPanel.style.display = "flex";
    
    submitBtn.style.display = "none";
    nextBtn.style.display = "block";
    if (vite <= 0) {
        window.pendingDefeat = true;
        nextBtn.innerText = "VAI AI RISULTATI ➔";
    } else {
        window.pendingDefeat = false;
        nextBtn.innerText = "PROSSIMA DOMANDA ➔";
    }
}

        function playTurn() {
            // SCUDO ANTI-DOMANDE FANTASMA: Se la partita è finita, abortisce immediatamente
            if (document.getElementById("game-over-screen").style.display === "flex") return;
	
            // SCUDO AUTO-SAVE LIVELLO 8: Ricalcola il timer massimo se si riprende la partita
            if (currentLevel === 8 && typeof window.maxTurniVendetta === 'undefined') {
                window.maxTurniVendetta = Math.max(10, Math.min(30, debiti.length * 2));
            }

            let debitiGiocabili = currentLevel === 8 ? debiti.filter(d => !d.rinviato) : [];
            if (currentLevel === 8 && (logQuestionCounter >= window.maxTurniVendetta || debitiGiocabili.length === 0)) {
                logQuestionCounter = Math.min(logQuestionCounter, window.maxTurniVendetta);
                let veraVittoria = (debiti.length === 0);
                window.pendingVictory = veraVittoria;
                popolaGameOver(veraVittoria);
                return;
            }

            turnStartTime = Date.now();
            bandieraContainer.style.display = "none";
            
            eventBadge.style.display = "none";
            eventBadge.innerHTML = "";
            eventBadge.style.backgroundColor = "#2a2a2a";
            eventBadge.style.color = "#fff";

            let oldGrid = document.getElementById("combo-flags-grid");
            if (oldGrid) oldGrid.remove();

            inputEl.value = "";
            try {
                currentTurnData = generateQuestion();
            } catch(e) {
                console.warn("Loop di generazione evitato, riavvio in sicurezza...");
                setTimeout(playTurn, 50);
                return;
            }
            questionEl.innerHTML = currentTurnData.questionText;

            // --- NUOVA LOGICA: Generiamo le opzioni subito per il Livello 0 ---
            let opzioniL0 = [];
            if (currentLevel === 0) {
                opzioniL0 = generaDistrattori(currentTurnData);
                currentTurnData.sigleOpzioniL0 = opzioniL0.map(o => o.sigla);
            }

            if (voiceModeActive) {
                let testoDaLeggere = currentTurnData.questionText;
                
                if (currentLevel === 0) {
                    testoDaLeggere += "... Le opzioni sono: " + opzioniL0[0].text + ", " + opzioniL0[1].text + ", oppure " + opzioniL0[2].text;
                }

                // --- NUOVA LOGICA: LETTURA RALLENTATA PER I BERSAGLI NEI FORMATI 0 e 1 ---
                if (currentTurnData.format === 0 || currentTurnData.format === 1) {
                    let startTag = testoDaLeggere.lastIndexOf("<strong>");
                    let endTag = testoDaLeggere.lastIndexOf("</strong>");
                    
                    if (startTag !== -1 && endTag !== -1) {
                        let introduzione = testoDaLeggere.substring(0, startTag);
                        let bersaglio = testoDaLeggere.substring(startTag + 8, endTag);
                        let chiusura = testoDaLeggere.substring(endTag + 9); // IL FIX: Salva e legge le opzioni finali!
                        
                        let currentDefaultSpeed = typeof voiceSpeed !== 'undefined' ? voiceSpeed : 1.0;
                        let slowSpeed = currentDefaultSpeed * 0.8;
                        
                        parla(introduzione, function() {
                            parla(bersaglio, function() {
                                // Legge il resto della frase e le alternative prima di accendere il microfono
                                parla(chiusura, function() {
                                    if (assistantRec && !isListening) innescaMicrofonoConDing();
                                    if (timerState === "reading") activateMainTimer();
                                }, true);
                            }, true, slowSpeed); 
                        }, true); 
                    } else {
                        parla(testoDaLeggere, function() {
                            if (assistantRec && !isListening) innescaMicrofonoConDing();
                            if (timerState === "reading") activateMainTimer();
                        }, true);
                    }
                } else {
                    parla(testoDaLeggere, function() {
                        if (assistantRec && !isListening) innescaMicrofonoConDing();
                        if (timerState === "reading") activateMainTimer();
                    }, true);
                }
            }
            
            logQuestionCounter++;
            debugGameLog += "----------------------------------------\n[DOMANDA " + logQuestionCounter + "]\n";
            debugGameLog += "TESTO: " + currentTurnData.questionText.replace(/<[^>]*>?/gm, '') + "\n";
            debugGameLog += "TARGET IA: " + currentTurnData.targetNode.nome + " (" + currentTurnData.targetNode.sigla + ") - Formato Iniziale: " + currentTurnData.format + "\n";
            debugGameLog += "VALIDE (" + currentTurnData.maxPossible + "): " + currentTurnData.validAnswersCache.join(", ") + "\n";
            
            if (currentTurnData.format === 9 || currentTurnData.format === 10) {
                bandieraImg.onerror = function() {
                    this.style.display = 'none'; 
                    questionEl.innerHTML += "<br><span style='font-size:16px; color:#f44336; font-weight:bold;'><br>Errore caricamento immagine.<br>Salto in 2 secondi...</span>";
                    inputEl.disabled = true; submitBtn.disabled = true; surrenderBtn.style.display = "none";
                    actionTimeout = setTimeout(() => {
                        inputEl.disabled = false; submitBtn.disabled = false;
                        playTurn();
                    }, 2000); 
                };
                bandieraImg.src = "GIF/" + currentTurnData.targetNode.sigla.toLowerCase() + ".jpg";
                bandieraImg.style.display = "block";
                bandieraContainer.style.display = "block";
            }
            
            surrenderBtn.style.display = "block";
            
            let isMulti = (currentLevel === 4 || (currentLevel === 5 && currentTurnData.numReq > 1) || (currentLevel === 8 && currentTurnData.numReq > 1));
            let useTimer = (currentLevel === 4 || currentLevel === 6 || (currentLevel === 5 && customConfig.timer));

            if (isMulti) {
                comboInserted = [];
                aggiornaComboUI();
            } else {
                comboTracker.style.display = "none";
            }

            if (currentLevel === 6) {
                timerContainer.style.display = "block";
                startTimerSandboxOrL4(10); 
            } else if (currentLevel === 8) {
                timerContainer.style.display = "block";
                timerBar.style.transition = "width 0.5s ease-in-out";
                timerBar.style.backgroundColor = "#ff9800"; // Barra Arancione
                let safeCounter = Math.min(logQuestionCounter, window.maxTurniVendetta);
                let pct = (safeCounter / window.maxTurniVendetta) * 100;
                timerBar.style.width = pct + "%";
                timerStatus.innerText = `DEBITI RESIDUI: ${debiti.length} (Domanda ${safeCounter}/${window.maxTurniVendetta})`;
            } else if (useTimer) {
                let mathTime = 15 * (currentTurnData.numReq + currentTurnData.numVariables - 1);
                if (mathTime < 15) mathTime = 15; 
                startTimerSandboxOrL4(mathTime);
            } else {
                timerContainer.style.display = "none";
            }
            
            if(currentLevel === 5 || currentLevel === 7 || currentLevel === 8) document.getElementById("termina-custom-btn").style.display = "block";

	    let mcContainer = document.getElementById("mc-container");
            
            // Se siamo al Livello 0 (sia a mano che a voce)
            if (currentLevel === 0) {
                // Nascondiamo la barra testuale SEMPRE (elimina il moncherino verde)
                inputEl.style.display = "none"; 
                submitBtn.style.display = "none"; 
                
                if (mcContainer) {
                    mcContainer.style.display = "flex";
                    mcContainer.innerHTML = "";
                    
                    // Usiamo le opzioni generate a inizio turno
                    opzioniL0.forEach(opz => {
                        let btn = document.createElement("button");
                        btn.className = "mc-option-btn"; 
                        
                        if (currentTurnData.format === 13) {
                            btn.innerHTML = `<img src="GIF/${opz.sigla.toLowerCase()}.jpg" style="height:60px; border-radius:4px; box-shadow:0 2px 5px rgba(0,0,0,0.5);">`;
                        } else {
                            btn.innerText = opz.text;
                        }
                        
                        btn.onclick = function() {
                            if (inputEl.disabled) return; 
                            let allBtns = document.getElementsByClassName("mc-option-btn");
                            for(let b of allBtns) {
                                if (b !== this) b.style.display = "none";
                            }
                            
                            if (opz.isCorrect) {
                                this.classList.add("correct-choice");
                            } else {
                                this.classList.add("wrong-choice");
                                let btnCorretto = document.createElement("div");
                                btnCorretto.className = "mc-correct-btn";
                                let corrOpz = opzioniL0.find(o => o.isCorrect);
                                if (currentTurnData.format === 13) {
                                    btnCorretto.innerHTML = `Era questa: <br><img src="GIF/${corrOpz.sigla.toLowerCase()}.jpg" onclick="window.openFlagModal(this.src)" style="height:40px; margin-top:5px; border-radius:4px; cursor:pointer;" onerror="this.style.display='none'">`;
                                } else {
                                    btnCorretto.innerText = "La risposta corretta era: " + corrOpz.text;
                                }
                                mcContainer.appendChild(btnCorretto);
                            }
                            
                            inputEl.value = opz.text;
                            processaRisposta();
                        };
                        mcContainer.appendChild(btn);
                    });
                }
            } else {
                // Per TUTTI GLI ALTRI LIVELLI (1-7)
                inputEl.style.display = "block";
                submitBtn.style.display = "block"; 
                if (mcContainer) mcContainer.style.display = "none";
            }
            
            // FOTOGRAFA LA PARTITA (Auto-Save invisibile)
            autoSaveGame();
        }

function processaRisposta() {
    // Lucchetto Assoluto: Se la tastiera è disabilitata (es. il turno è appena finito o si sta ricaricando), scarta immediatamente l'input fantasma o ritardato del microfono.
    let inputEl = document.getElementById("answer-input");
    if (inputEl.disabled) return;

    clearTimeout(actionTimeout);
    let inputStr = inputEl.value.trim().toLowerCase();
    if (!inputStr) return;

    let isMulti = (currentLevel === 4 || (currentLevel === 5 && currentTurnData.numReq > 1) || (currentLevel === 8 && currentTurnData.numReq > 1));
    let useTimer = (currentLevel === 4 || currentLevel === 6 || (currentLevel === 5 && customConfig.timer));

    if (useTimer && timerState === "reading") activateMainTimer();

    if (isMulti) {
        let inputStrClean = inputStr.toLowerCase();
        let alreadyInCombo = comboInserted.map(s => s.toLowerCase()).includes(inputStrClean);

        if (alreadyInCombo) {
            if (voiceModeActive) {
                try { assistantRec.stop(); isListening = false; } catch(e) {}
                parla("Già usata.", function() {
                    if (assistantRec && !isListening) window.innescaMicrofonoConDing();
                });
            }
            inputEl.classList.add("shake", "warning-flash");
            setTimeout(()=> inputEl.classList.remove("shake", "warning-flash"), 400);
            inputEl.value = "";
            let oldPlaceholder = inputEl.placeholder;
            inputEl.placeholder = "Risposta già inserita!";
            setTimeout(() => { if (inputEl.placeholder === "Risposta già inserita!") inputEl.placeholder = oldPlaceholder; }, 1500);
            return; 
        }
        
// --- BLOCCO "GIÀ USATA, CAMBIA!" PER COMBO LV8 (Regola del doppio) ---
        if (currentLevel === 8 && currentTurnData && currentTurnData.debitoIndex !== undefined) {
            let deb = debiti[currentTurnData.debitoIndex];
            if (deb && deb.sigleUsate && deb.sigleUsate.length > 0) {
                let rimasteLibere = currentTurnData.maxPossible - deb.sigleUsate.length;
                if (rimasteLibere > currentTurnData.numReq) {
                    let resCheck = checkSingleAnswer(inputStr, currentTurnData, currentLevel);
                    if (resCheck.isCorrect && deb.sigleUsate.includes(resCheck.matchedCountry.sigla)) {
                        if (voiceModeActive) {
                            try { assistantRec.stop(); isListening = false; } catch(e) {}
                            parla("Già usata, cambia.", function() {
                                if (assistantRec && !isListening) window.innescaMicrofonoConDing();
                            });
                        }
                        inputEl.classList.add("warning-flash", "shake");
                        setTimeout(() => {
                            inputEl.classList.remove("warning-flash", "shake");
                            inputEl.focus();
                        }, 400);
                        inputEl.value = "";
                        let oldPlaceholder = inputEl.placeholder;
                        inputEl.placeholder = "L'hai già usata, CAMBIA!";
                        setTimeout(() => {
                            if (inputEl.placeholder === "L'hai già usata, CAMBIA!") inputEl.placeholder = oldPlaceholder;
                        }, 1500);
                        return;
                    }
                }
            }
        }

        comboInserted.push(inputEl.value.trim()); 
        totalAnswersSubmitted++; 
        inputEl.value = "";
        aggiornaComboUI();

        if (comboInserted.length === currentTurnData.numReq) eseguiValidazioneMultipla(false);
        return;
    }

    let res = checkSingleAnswer(inputStr, currentTurnData, currentLevel);
    
    let isDuplicateL8 = false;
    if (currentLevel === 8 && res.isCorrect && !isMulti && currentTurnData.maxPossible > 1) {
        let deb = debiti[currentTurnData.debitoIndex];
        if (deb && deb.sigleUsate && deb.sigleUsate.includes(res.matchedCountry.sigla)) {
            isDuplicateL8 = true;
        }
    }
    
    if ((currentLevel === 6 && res.isCorrect && !isMulti && nazioniUsate.includes(res.matchedCountry.sigla)) || isDuplicateL8) {
        if (voiceModeActive) {
            try { assistantRec.stop(); isListening = false; } catch(e) {}
            parla("Già usata.", function() {
                if (assistantRec && !isListening) window.innescaMicrofonoConDing();
            });
        }
        let wasActive = (timerState === "active");
        let currentQ = logQuestionCounter; 
        
        if (wasActive) {
            stopTimer(); 
            timerBar.style.backgroundColor = "#ff9800"; 
            setTimeout(() => {
                if (logQuestionCounter === currentQ && !inputEl.disabled) {
                    activateMainTimer();
                }
            }, 3000);
        }

        inputEl.classList.add("warning-flash", "shake");
        setTimeout(() => {
            inputEl.classList.remove("warning-flash", "shake");
            if (currentLevel === 6 || currentLevel === 8 || (!voiceModeActive && currentLevel <= 5)) {
                inputEl.focus(); 
            }
        }, 400);
        inputEl.value = "";
        
        let oldPlaceholder = inputEl.placeholder;
        inputEl.placeholder = "L'hai già usata, CAMBIA!";
        setTimeout(() => { 
            if (inputEl.placeholder === "L'hai già usata, CAMBIA!") inputEl.placeholder = oldPlaceholder; 
        }, 1500);
        return; 
    }

    totalAnswersSubmitted++;
    totalActiveTimeMs += (Date.now() - turnStartTime);
    let actionTimeNum = (Date.now() - turnStartTime) / 1000;
    let actionTime = actionTimeNum.toFixed(1);

    if (res.isCorrect) {
        // --- CALCOLO SEGRETO PER I BADGE DEL LIVELLO 6 ---
        if (currentLevel === 6) {
            // ARTIFICIERE: si salva a meno di 2 secondi dall'esplosione!
            if (activeTimeLeft <= 2) {
                if (typeof gameData !== 'undefined') gameData.sprintBombaExtremis = (gameData.sprintBombaExtremis || 0) + 1;
                else window.sprintBombaExtremis = (window.sprintBombaExtremis || 0) + 1;
            }
            
            // SANGUE FREDDO: risponde entro 5 secondi netti
            if (actionTimeNum <= 5) {
                window.serieFulminea = (window.serieFulminea || 0) + 1;
                window.maxSerieFulminea = Math.max((window.maxSerieFulminea || 0), window.serieFulminea);
            } else {
                window.serieFulminea = 0; // Se ci metti più di 5s, la serie di Sangue Freddo si spezza
            }
        }
        // -------------------------------------------------
        triggerVibration(30);
        playSound("esatto");
        if (useTimer) stopTimer();
        
        let sigla = res.matchedCountry.sigla;

        // --- SALVATAGGIO SIGLA NELLA MEMORIA DEL DEBITO L8 ---
        if (currentLevel === 8 && currentTurnData && currentTurnData.debitoIndex !== undefined) {
            let deb = debiti[currentTurnData.debitoIndex];
            if (deb) {
                if (!deb.sigleUsate) deb.sigleUsate = [];
                if (!deb.sigleUsate.includes(sigla)) deb.sigleUsate.push(sigla);
            }
        }
        // -----------------------------------------------------

        // --- DINAMICA ALIAS SEGRETO ---
        // Se la nazione indovinata non era tra le "ufficiali" calcolate originariamente dal motore:
        if (currentTurnData.validSiglas && !currentTurnData.validSiglas.includes(sigla)) {
            currentTurnData.validSiglas.push(sigla); // Inseriscila nel calderone valido
            currentTurnData.maxPossible++;           // Dinamicamente, le soluzioni passano da 2 a 3!
        }
        // -----------------------------

        nazioniDigitateCount[sigla] = (nazioniDigitateCount[sigla] || 0) + 1;

        if (currentTurnData.validSiglas && currentTurnData.validSiglas.length <= 30) {
            currentTurnData.validSiglas.forEach(s => {
                if (s !== sigla) nazioniIgnorateCount[s] = (nazioniIgnorateCount[s] || 0) + 1;
            });
        }

        let lazyMargin = 2; 
        let applyMalus = (currentLevel >= 1 && currentLevel <= 3) || currentLevel === 7 || (currentLevel === 5 && !customConfig.timer);
        let isLazy = (applyMalus && nazioniUsate.includes(sigla) && currentTurnData.maxPossible > currentTurnData.numReq + lazyMargin);
        if (!nazioniUsate.includes(sigla)) nazioniUsate.push(sigla);

        esatte++;
        currentStreak++;
        if (currentStreak > bestStreak) bestStreak = currentStreak;
        
        // NUOVA LOGICA: Accumula la serie per la Fenice solo se sei a un passo dalla morte
        if (vite === 1) {
            currentStreakOneLife++;
            if (currentStreakOneLife > bestStreakOneLife) bestStreakOneLife = currentStreakOneLife;
        } else {
            currentStreakOneLife = 0; // Appena guadagni un cuore, la serie si interrompe
        }

        // --- CONTROLLO STATO DEBITO PRIMA DI AGGIORNARLO ---
        let isDebitoSaldato = false;
        if (currentLevel === 8 && currentTurnData && currentTurnData.debitoIndex !== undefined && debiti[currentTurnData.debitoIndex]) {
            isDebitoSaldato = (debiti[currentTurnData.debitoIndex].progress === 1);
        }

        // --- NUOVO CALCOLO PUNTEGGI IBRIDO ---
        let puntiGuadagnati = 0;
        if (currentLevel === 0 || currentLevel === 8) {
            puntiGuadagnati = (currentLevel === 8) ? 0 : 50;
        } else {
            let isComboMode = (currentLevel === 4) || (currentLevel === 5 && customConfig.maxCombo > 1);
            
            if (isComboMode) {
                // Applica la severa formula proporzionale delle combo anche se è uscita 1 sola richiesta
                if ([0, 1, 9, 10].includes(currentTurnData.format) && !currentTurnData.isComboInception) {
                    puntiGuadagnati = (currentTurnData.format === 10) ? 20 : 15;
                } else {
                    let maxP = 100; // Valore base per singola risposta
                    let multiplier = 1 / currentTurnData.maxPossible;
                    puntiGuadagnati = Math.round((maxP * multiplier) / 10) * 10;
                    if (puntiGuadagnati < 10) puntiGuadagnati = 10;
                }
            } else {
                // Modalità classica (Livelli 1, 2, 3, 7 e Livello 5 con Combo=1)
                puntiGuadagnati = calcolaPuntiDomandaL1_3(currentTurnData.format, currentTurnData.maxPossible, currentTurnData.isComboInception);
            }
        }
        // ------------------------------------
        
        let badgeText = "";
        let badgeBorder = "#555";
        let virtualLevel = currentLevel === 5 ? (customConfig.difficolta === 'facile' ? 1 : (customConfig.difficolta === 'medio' ? 2 : 3)) : currentLevel;

        if (currentLevel !== 0 && currentLevel !== 8) {
            if (virtualLevel < 3 && res.matchedCountry.livello > virtualLevel) { 
                puntiGuadagnati *= 2; 
                badgeText += "⭐ OTTIMA SCELTA! (Bonus Audacia x2)<br>";
                badgeBorder = "#ffd700";
            }
            if (isLazy) {
                puntiGuadagnati = Math.floor(puntiGuadagnati / 2);
                badgeText += "⚠️ DÉJÀ VU! (Malus pigrizia)<br>";
                badgeBorder = "#ff9800";
                dejavuPenalties++;
                if (currentTurnData.validSiglas && currentTurnData.validSiglas.length > 0 && currentTurnData.validSiglas.every(s => nazioniUsate.includes(s))) {
                    forcedMalusCount++; }
                }
            }
        
        punteggio += puntiGuadagnati;

        gestisciDebito(true);

        debugGameLog += `-> ESITO [${actionTime}s] [${puntiGuadagnati}pti]: ✅ CORRETTO (Input: ` + inputStr + " -> Riconosciuto: " + res.matchedCountry.nome + ")\n\n";

        let hasWon = (currentLevel === 6 && esatte >= levelDb.length) || (currentLevel === 1 && punteggio >= 2500) || (currentLevel === 2 && punteggio >= 3500);
        let isEndlessTrig = ((currentLevel === 3 || currentLevel === 4 || currentLevel === 7) && punteggio >= 10000 && !endlessVittoriaSbloccata) || (currentLevel === 0 && punteggio >= 1500 && !endlessVittoriaSbloccata);
        if (isEndlessTrig) endlessVittoriaSbloccata = true;

        let currentMaxVite = customConfig.vite > 5 ? customConfig.vite : maxVite;
        if (currentLevel !== 6 && !hasWon && punteggio >= prossimoCuore && vite < currentMaxVite) {
            vite++; prossimoCuore += 750; 
            badgeText += "❤️ +1 VITA EXTRA!<br>";
            badgeBorder = "#f44336";
        }

        aggiornaUI();

        let oldGrid = document.getElementById("combo-flags-grid");
        if (oldGrid) oldGrid.remove();

        if (currentTurnData.format === 9 || currentTurnData.format === 10) {
            bandieraImg.style.display = "block";
            bandieraContainer.style.display = "block";
            if (currentTurnData.isComboInception) {
                let gridContainer = document.createElement("div");
                gridContainer.id = "combo-flags-grid";
                gridContainer.className = "combo-flag-grid";
                let img = document.createElement("img");
                img.src = "GIF/" + sigla.toLowerCase() + ".jpg";
                img.className = "combo-flag-img";
                img.onclick = function() { window.openFlagModal(this.src); };
                img.onerror = function() { this.style.display = 'none'; };
                gridContainer.appendChild(img);
                bandieraContainer.appendChild(gridContainer);
            }
        } else if (currentTurnData.format === 13) {
            bandieraImg.style.display = "none"; bandieraContainer.style.display = "none";
        } else {
            bandieraImg.onerror = function() { this.style.display = 'none'; };
            bandieraImg.src = "GIF/" + sigla.toLowerCase() + ".jpg";
            bandieraImg.style.display = "block"; bandieraContainer.style.display = "block";
        }

                let isCapitalReq = currentTurnData.format === 0 || currentTurnData.format === 6 || currentTurnData.format === 10 || (currentTurnData.format === 12 && currentTurnData.f12AskCapital);
        
        let dName = getBestDisplayName(res.matchedCountry, inputStr, currentTurnData.reqInit);
        let cName = isCapitalReq ? getBestDisplayCapital(res.matchedCountry, inputStr, currentTurnData.reqCapInit, currentTurnData.reqCapFin) : "";

        // FIX SINTASSI: Usa i backtick normali e le variabili pulite!
        let nomeInserito = isCapitalReq ? `${cName} (${dName})` : dName;

        let arrayNomiPrimariTrovati = [];
        arrayNomiPrimariTrovati.push(nomeInserito);

        if (currentTurnData.maxPossible > 1) {
            let rimanenti = [];
            for (let i = 0; i < currentTurnData.validAnswersCache.length; i++) {
                if (currentTurnData.validSiglas[i] !== res.matchedCountry.sigla) {
                    rimanenti.push(currentTurnData.validAnswersCache[i].replace(/\*/g, ''));
                }
            }
            if (rimanenti.length > 0) {
                comboTracker.style.display = "block";
                comboTracker.innerHTML = `<span style="color:#aaa; font-size:14px; margin-top:5px; text-align:center; display:block;">Altre risposte valide: ${rimanenti.join(", ")}</span>`;
            } else {
                comboTracker.style.display = "none";
            }
        } else {
            comboTracker.style.display = "none";
        }


        if (hasWon) {
            if (currentLevel === 6) {
                if (configL6.bacino === 'sprint') {
                    badgeText = `<span style="color:#2196f3; font-size:16px;">⚡ SPRINT SUPERATO! (50/50)</span><br>` + badgeText;
                    badgeBorder = "#2196f3";
                } else if (configL6.bacino === 'onu') {
                    badgeText = `<span style="color:#4caf50; font-size:16px;">🌍 DOMINIO GLOBALE! (193/193)</span><br>` + badgeText;
                    badgeBorder = "#4caf50";
                } else {
                    badgeText = `<span style="color:#ffd700; font-size:16px;">🏆 INUMANO! DATABASE COMPLETATO!</span><br>` + badgeText;
                    badgeBorder = "#ffd700";
                }
            } else {
                badgeText = `<span style="color:#4caf50; font-size:16px;">🏆 VITTORIA! Livello Superato!</span><br>` + badgeText;
                badgeBorder = "#4caf50";
            }
            // Assegna il punteggio corretto tranne che per il Livello 6
            let ptiVittoria = currentLevel === 6 ? null : puntiGuadagnati;
            UI.mostraSuccesso(ptiVittoria, nomeInserito, badgeText, badgeBorder);
            
            window.pendingVictory = true;
            nextBtn.innerText = "VAI AI RISULTATI ➔";
        }
        
	else if (isEndlessTrig) {
            if (currentLevel === 0) {
                badgeText = `<span style="color:#4caf50; font-size:16px;">🎓 LIVELLO COMPLETATO!</span><br>` + badgeText;
                badgeBorder = "#4caf50";
                document.getElementById("ritirati-btn").innerHTML = "🚪 TERMINA LA SFIDA";
                document.getElementById("continua-btn").innerHTML = "🔁 CONTINUA LA SFIDA";
            } else {
                badgeText = `<span style="color:#ffd700; font-size:16px;">👑 VITTORIA! Sei una Leggenda! Scegli se continuare:</span><br>` + badgeText;
                badgeBorder = "#ffd700";
                document.getElementById("ritirati-btn").innerHTML = "🏆 RITIRATI DA LEGGENDA";
                document.getElementById("continua-btn").innerHTML = "⚔️ CONTINUA LA SFIDA";
            }
            UI.mostraSuccesso(puntiGuadagnati, nomeInserito, badgeText, badgeBorder);
            nextBtn.style.display = "none";
            document.getElementById("ritirati-btn").style.display = "block";
            document.getElementById("continua-btn").style.display = "block";
        } else {
            if (currentLevel === 0) {
                badgeText = `<span style="color:#4caf50; font-size:18px;">✅ Corretto! +${puntiGuadagnati}pt</span><br>` + badgeText;
                UI.mostraSuccesso(null, "", badgeText, "#4caf50");
            } else if (currentLevel === 8) {
                if (isDebitoSaldato) {
                    badgeText = `<span style="color:#ff9800; font-size:16px; font-weight:bold;">✅ DEBITO SALDATO!</span><br>` + badgeText;
                }
                UI.mostraSuccesso(null, nomeInserito, badgeText, "#ff9800");
            } else {
                let pti = (currentLevel === 6) ? null : puntiGuadagnati;
                UI.mostraSuccesso(pti, nomeInserito, badgeText, badgeBorder);
            }
        }
    } else {
        if (currentLevel === 6) {
            inputEl.classList.add("shake", "wrong-flash");
            setTimeout(() => inputEl.classList.remove("shake", "wrong-flash"), 400);
            inputEl.value = "";
        } else {
            if (useTimer) stopTimer();
            triggerVibration([100, 50, 100]);
            playSound("errore");
            failStandard(inputStr);
        }
    }
}

function eseguiValidazioneMultipla(isTimeout = false) {
    totalActiveTimeMs += (Date.now() - turnStartTime);
    let useTimer = (currentLevel === 4 || currentLevel === 6 || (currentLevel === 5 && customConfig.timer));
    let pct = useTimer ? (activeTimeLeft / activeTimeTotal) * 100 : 100;
    if (useTimer) stopTimer();

    if (comboInserted.length === 0) {
        triggerVibration([100, 50, 100]);
        failMulti(isTimeout ? "Tempo scaduto!" : "Errore nella combo!", "");
        return;
    }

    let allCorrect = true;
    let matchedSiglas = [];
    let matchedCountriesInfos = [];

    for (let ans of comboInserted) {
        let res = checkSingleAnswer(ans, currentTurnData, currentLevel);
        if (res.isCorrect) {
            if (matchedSiglas.includes(res.matchedCountry.sigla)) allCorrect = false; 
            else { 
                matchedSiglas.push(res.matchedCountry.sigla); 
                matchedCountriesInfos.push(res); 
                
                // --- DINAMICA ALIAS SEGRETO PER LE COMBO ---
                if (currentTurnData.validSiglas && !currentTurnData.validSiglas.includes(res.matchedCountry.sigla)) {
                    currentTurnData.validSiglas.push(res.matchedCountry.sigla);
                    currentTurnData.maxPossible++; // Aumenta il divisore per abbassare il punteggio
                }
                // ------------------------------------------
            }
        } else allCorrect = false; 
    }

    let allAlreadyUsed = (currentTurnData.validSiglas && currentTurnData.validSiglas.length > 0 && currentTurnData.validSiglas.every(s => nazioniUsate.includes(s)));

	matchedCountriesInfos.forEach(info => {
        nazioniDigitateCount[info.matchedCountry.sigla] = (nazioniDigitateCount[info.matchedCountry.sigla] || 0) + 1;
    });

    if (!allCorrect) {
        triggerVibration([100, 50, 100]);
        failMulti(isTimeout ? "Tempo scaduto con errori!" : "Errore nella combo!", comboInserted.map(s => s.toUpperCase()).join(", "));
        return;
    }

    let isGrazia = false;
    if (isTimeout && comboInserted.length < currentTurnData.numReq) {
        if (currentTurnData.numReq >= 3 && comboInserted.length >= 2) isGrazia = true; 
        else {
            triggerVibration([100, 50, 100]);
            failMulti("Tempo scaduto!", comboInserted.map(s => s.toUpperCase()).join(", "));
            return;
        }
    }

    if (allCorrect || isGrazia) {
        triggerVibration(30);
        playSound("esatto");
               
        if (currentTurnData.validSiglas && currentTurnData.validSiglas.length <= 30) {
            currentTurnData.validSiglas.forEach(s => {
                if (!matchedSiglas.includes(s)) nazioniIgnorateCount[s] = (nazioniIgnorateCount[s] || 0) + 1;
            });
        }
        
        let badgeText = ""; let badgeBorder = "#555"; let badgeBg = "#2a2a2a"; let badgeTxtColor = "#fff";

        if (isGrazia) {
            grazieRicevuteCount++;
            let mancanti = currentTurnData.numReq - comboInserted.length;
            badgeText = `🕊️ GRAZIA RICEVUTA! (${mancanti === 1 ? 'Mancava' : 'Mancavano'} ${mancanti} ${mancanti === 1 ? 'risposta' : 'risposte'})<br>`;
            badgeBorder = "#ffd700"; badgeBg = "rgba(255, 255, 255, 0.1)"; badgeTxtColor = "#ffd700";
        } else if (pct > 0 && pct <= 25) {
            fotofinishCount++;
            badgeText += "⏱️ FOTOFINISH! Che salvataggio!<br>";
            badgeBorder = "#2196f3";
        }
        
        esatte ++; currentStreak++;
        if (currentStreak > bestStreak) bestStreak = currentStreak;
        
        // NUOVA LOGICA: Accumula la serie per la Fenice solo se sei a un passo dalla morte
        if (vite === 1) {
            currentStreakOneLife++;
            if (currentStreakOneLife > bestStreakOneLife) bestStreakOneLife = currentStreakOneLife;
        } else {
            currentStreakOneLife = 0; // Appena guadagni un cuore, la serie si interrompe
        }

        let basePunti = 0;
        if ([0, 1, 9, 10].includes(currentTurnData.format) && !currentTurnData.isComboInception) {
            basePunti = (currentTurnData.format === 10) ? 20 : 15;
        } else {
            let maxP = currentTurnData.numReq * 100;
            let multiplier = currentTurnData.numReq / currentTurnData.maxPossible;
            basePunti = Math.round((maxP * multiplier) / 10) * 10;
            if (basePunti < 10) basePunti = 10; 
        }

        let puntiRound = 0; let lazyNames = []; let audaceNames = [];
        let isL5Relax = (currentLevel === 5 && !customConfig.timer);
        let virtualLevel = currentLevel === 5 ? (customConfig.difficolta === 'facile' ? 1 : (customConfig.difficolta === 'medio' ? 2 : 3)) : (currentLevel === 7 ? 2 : currentLevel);

        if (isGrazia) {
            let mancanti = currentTurnData.numReq - comboInserted.length;
            let pRound = Math.round(basePunti / Math.pow(2, mancanti));
            puntiRound = Math.round(pRound / 5) * 5; 
            if (puntiRound < 5) puntiRound = 5;
            matchedCountriesInfos.forEach(info => { if (!nazioniUsate.includes(info.matchedCountry.sigla)) nazioniUsate.push(info.matchedCountry.sigla); });
        } else {
            let pointsPerCountry = basePunti / comboInserted.length;
            matchedCountriesInfos.forEach(info => {
                let sigla = info.matchedCountry.sigla; let dName = capitalize(info.matchedCountry.nome); let p = pointsPerCountry;
                if (isL5Relax && nazioniUsate.includes(sigla) && currentTurnData.maxPossible > currentTurnData.numReq + 2) { p = p / 2; lazyNames.push(dName); }
                if (virtualLevel < 3 && info.matchedCountry.livello > virtualLevel) { p = p * 2; audaceNames.push(dName); }
                if (!nazioniUsate.includes(sigla)) nazioniUsate.push(sigla); 
                puntiRound += p;
            });
            puntiRound = Math.round(puntiRound / 5) * 5; if (puntiRound < 5) puntiRound = 5;
            
            if (audaceNames.length > 0) { badgeText += `⭐ AUDACIA su ${audaceNames.join(", ")} (x2)<br>`; if (!isGrazia) badgeBorder = "#ffd700"; }
            if (lazyNames.length > 0) { 
            badgeText += `⚠️ DÉJÀ VU su ${lazyNames.join(", ")} (-50%)<br>`; 
            if (!isGrazia && audaceNames.length === 0) badgeBorder = "#ff9800"; 
            dejavuPenalties++;
	    if (allAlreadyUsed) forcedMalusCount++;
            }
        }
        
        let isDebitoSaldato = false;
        if (currentLevel === 8 && currentTurnData && currentTurnData.debitoIndex !== undefined && debiti[currentTurnData.debitoIndex]) {
            isDebitoSaldato = (debiti[currentTurnData.debitoIndex].progress === 1);
        }

// --- SALVATAGGIO SIGLE COMBO NELLA MEMORIA DEL DEBITO L8 ---
        if (currentLevel === 8 && currentTurnData && currentTurnData.debitoIndex !== undefined) {
            let deb = debiti[currentTurnData.debitoIndex];
            if (deb) {
                if (!deb.sigleUsate) deb.sigleUsate = [];
                matchedSiglas.forEach(s => {
                    if (!deb.sigleUsate.includes(s)) deb.sigleUsate.push(s);
                });
            }
        }

        if (currentLevel === 8) puntiRound = 0; // Azzera i punti per il Livello 8
        punteggio += puntiRound;
        
        gestisciDebito(true);

        let comboTimeNum = (Date.now() - turnStartTime) / 1000;
        debugGameLog += `-> ESITO COMBO [${comboTimeNum.toFixed(1)}s tot | ${(comboTimeNum / comboInserted.length).toFixed(1)}s/risp] [${puntiRound}pti]: ✅ SUPERATA` + (isGrazia ? " CON GRAZIA" : "") + " (Trovate: " + comboInserted.join(", ") + ")\n\n";

        let currentMaxVite = customConfig.vite > 5 ? customConfig.vite : maxVite;
        if (currentLevel !== 6 && punteggio >= prossimoCuore && vite < currentMaxVite) {
            vite++; prossimoCuore += 750; 
            badgeText += "❤️ +1 VITA EXTRA!<br>";
            if (!isGrazia) badgeBorder = "#f44336";
        }

        aggiornaUI();

        let oldGrid = document.getElementById("combo-flags-grid");
        if (oldGrid) oldGrid.remove();
        if (currentTurnData.format === 9 || currentTurnData.format === 10) bandieraImg.style.display = "block"; else bandieraImg.style.display = "none"; 

        if (currentTurnData.format !== 9 && currentTurnData.format !== 10 || currentTurnData.isComboInception) {
            let gridContainer = document.createElement("div"); gridContainer.id = "combo-flags-grid"; gridContainer.className = "combo-flag-grid";
            let row1 = document.createElement("div"); row1.className = "combo-flag-row";
            let row2 = document.createElement("div"); row2.className = "combo-flag-row";

            matchedCountriesInfos.forEach((info, index) => {
                let img = document.createElement("img"); 
                img.src = "GIF/" + info.matchedCountry.sigla.toLowerCase() + ".jpg"; 
                img.className = "combo-flag-img";
                img.style.cursor = "pointer"; 
                img.onclick = function() { openFlagModal(this.src); }; 
                img.onerror = function() { this.style.display = 'none'; };
                if (matchedCountriesInfos.length === 5) { 
                    if (index < 3) row1.appendChild(img); else row2.appendChild(img); 
                } else {
                    row1.appendChild(img);
                }
            });

            gridContainer.appendChild(row1);
            if (matchedCountriesInfos.length === 5) gridContainer.appendChild(row2);
            bandieraContainer.appendChild(gridContainer);
        }
        bandieraContainer.style.display = "block";

        let arrayNomiTrovati = []; let arrayNomiPrimariTrovati = []; let nomiTrovati = "";
        let isCapitalRequired = currentTurnData.format === 0 || currentTurnData.format === 6 || currentTurnData.format === 10 || (currentTurnData.format === 12 && currentTurnData.f12AskCapital);
        if (currentTurnData.isComboInception && (currentTurnData.format === 1 || currentTurnData.format === 9)) isCapitalRequired = false; 
        else if (currentTurnData.isComboInception && (currentTurnData.format === 0 || currentTurnData.format === 10)) isCapitalRequired = true;

        if (isCapitalRequired) {
            arrayNomiTrovati = matchedCountriesInfos.map((info, idx) => {
                let inputUtente = comboInserted[idx];
                let capStr = getBestDisplayCapital(info.matchedCountry, inputUtente, currentTurnData.reqCapInit, currentTurnData.reqCapFin);
                let nameStr = getBestDisplayName(info.matchedCountry, inputUtente, currentTurnData.reqInit);
                return capStr + " (" + nameStr + ")"; 
            });
            arrayNomiPrimariTrovati = arrayNomiTrovati;
        } else {
            arrayNomiTrovati = matchedCountriesInfos.map((info, idx) => {
                let inputUtente = comboInserted[idx];
                return getBestDisplayName(info.matchedCountry, inputUtente, currentTurnData.reqInit);
            });
            arrayNomiPrimariTrovati = arrayNomiTrovati;
        }

        nomiTrovati = arrayNomiTrovati.join(", ");

        let isEndlessTrig = false;
        if ((currentLevel === 3 || currentLevel === 4) && punteggio >= 10000 && !endlessVittoriaSbloccata) {
            isEndlessTrig = true; endlessVittoriaSbloccata = true;
        }

        if (currentTurnData.maxPossible > comboInserted.length) {
            let rimanenti = [];
            for (let i = 0; i < currentTurnData.validAnswersCache.length; i++) {
                // Ora confronta le sigle esatte al posto dei testi ballerini!
                if (!matchedSiglas.includes(currentTurnData.validSiglas[i])) {
                    rimanenti.push(currentTurnData.validAnswersCache[i].replace(/\*/g, ''));
                }
            }
            if (rimanenti.length > 0) {
                comboTracker.style.display = "block";
                comboTracker.innerHTML = `<span style="color:#aaa;">Altre risposte valide: ${rimanenti.join(", ")}</span>`;
            } else comboTracker.style.display = "none";
        } else comboTracker.style.display = "none";

        if (isEndlessTrig) {
            badgeText = `<span style="color:#ffd700; font-size:16px;">👑 VITTORIA! Sei una Leggenda! Scegli se continuare:</span><br>` + badgeText;
            badgeBorder = "#ffd700";
            
            UI.mostraSuccesso(puntiRound, nomiTrovati, badgeText, badgeBorder, badgeBg, badgeTxtColor);
            
            nextBtn.style.display = "none";
            document.getElementById("ritirati-btn").innerHTML = "🏆 RITIRATI DA LEGGENDA";
            document.getElementById("continua-btn").innerHTML = "⚔️ CONTINUA LA SFIDA";
            document.getElementById("ritirati-btn").style.display = "block";
            document.getElementById("continua-btn").style.display = "block";
        } else {
            if (currentLevel === 8) {
                if (isDebitoSaldato) {
                    badgeText = `<span style="color:#ff9800; font-size:16px; font-weight:bold;">✅ DEBITO SALDATO!</span><br>` + badgeText;
                }
                UI.mostraSuccesso(null, nomiTrovati, badgeText, "#ff9800", badgeBg, badgeTxtColor);
            } else {
                let pti = (currentLevel === 6) ? null : puntiRound;
                UI.mostraSuccesso(pti, nomiTrovati, badgeText, badgeBorder, badgeBg, badgeTxtColor);
            }
        }
    }
}
        function failStandard(wrongInput) {
            let failTime = ((Date.now() - turnStartTime) / 1000).toFixed(1);
            debugGameLog += `-> ESITO [${failTime}s] [0pti]: ❌ ERRORE (Input: ` + (wrongInput || "Nessuno") + ")\n\n";
            vite--;
            currentStreak = 0;
            currentStreakOneLife = 0;
            aggiornaUI();
            
            let domPulita = currentTurnData.questionText.replace(/<[^>]*>?/gm, ''); 
            let stringaSoluzioni = currentTurnData.validAnswersCache.join(", ");
            erroriCommessi.push({ 
                q: domPulita, 
                wrong: "Hai inserito: " + (wrongInput ? wrongInput.toUpperCase() : "Nessuna risposta"), 
                correct: "Risposte valide: " + stringaSoluzioni 
            });

gestisciDebito(false);

            inputEl.value = "";
            inputEl.classList.add("shake", "wrong-flash");
            inputEl.disabled = true;
            submitBtn.style.display = "none"; 
            surrenderBtn.style.display = "none";
            comboTracker.style.display = "none";

            errTitle.innerText = "❌ ERRORE!";
            errText.innerText = "Le risposte corrette erano: " + stringaSoluzioni;
            if (currentLevel !== 0) errPanel.style.display = "flex";
            
            submitBtn.style.display = "none";
            nextBtn.style.display = "block";
            if (vite <= 0) {
                window.pendingDefeat = true;
                nextBtn.innerText = "VAI AI RISULTATI ➔";
            } else {
                window.pendingDefeat = false;
                nextBtn.innerText = "PROSSIMA DOMANDA ➔";
            } 
        }

        function failMulti(reason, wrongInput) {
	    window.isTransitioning = true;
            playSound("errore"); 
            let failTimeNum = (Date.now() - turnStartTime) / 1000;
            let numRisp = comboInserted.length > 0 ? comboInserted.length : 1; 
            let timePerRisp = (failTimeNum / numRisp).toFixed(1);
            debugGameLog += `-> ESITO [${failTimeNum.toFixed(1)}s tot | ${timePerRisp}s/risp] [0pti]: ❌ FALLIMENTO COMBO (` + reason + ") (Input: " + (wrongInput || "Nessuno") + ")\n\n";
            vite--;
            currentStreak = 0;
            aggiornaUI();
            
            let domPulita = currentTurnData.questionText.replace(/<[^>]*>?/gm, ''); 
            let stringaSoluzioni = currentTurnData.validAnswersCache.join(", "); 
            erroriCommessi.push({ 
                q: domPulita, 
                wrong: reason + (wrongInput ? " Hai inserito: " + wrongInput : ""), 
                correct: "Risposte valide: " + stringaSoluzioni 
            });

gestisciDebito(false);

            inputEl.value = "";
            inputEl.classList.add("shake", "wrong-flash");
            inputEl.disabled = true;
            submitBtn.style.display = "none"; 
            surrenderBtn.style.display = "none";
            comboTracker.style.display = "none";
            
            errTitle.innerText = reason.includes("Tempo scaduto") ? "⏳ TEMPO SCADUTO!" : "❌ ERRORE!";
            errText.innerText = "Le risposte corrette erano: " + stringaSoluzioni;
            errPanel.style.display = "flex";
            
            submitBtn.style.display = "none";
            nextBtn.style.display = "block";
            if (vite <= 0) {
                window.pendingDefeat = true;
                nextBtn.innerText = "VAI AI RISULTATI ➔";
            } else {
                window.pendingDefeat = false;
                nextBtn.innerText = "PROSSIMA DOMANDA ➔";
            }
        }

        function ritiratiLeggenda() {
            inputEl.style.color = "";
            document.getElementById("ritirati-btn").style.display = "none";
            document.getElementById("continua-btn").style.display = "none";
            popolaGameOver(true);
        }

        function continuaSfida() {
            inputEl.style.color = "";
            document.getElementById("ritirati-btn").style.display = "none";
            document.getElementById("continua-btn").style.display = "none";
            
            let isMulti = (currentLevel === 4 || (currentLevel === 5 && (customConfig.maxCombo > 1 || customConfig.timer)));
            if (isMulti) {
                nextTurnMulti();
            } else {
                inputEl.classList.remove("correct-flash", "warning-flash");
                inputEl.value = "";
                inputEl.disabled = false;
                submitBtn.disabled = false;
                playTurn();
            }
        }
        
        function aggiornaUI() {
            // Cambia l'etichetta testuale "Punti:" in "Progresso:" solo per il L6
            if (puntiEl.parentNode.childNodes[0].nodeType === 3) {
                puntiEl.parentNode.childNodes[0].nodeValue = (currentLevel === 6) ? "Progresso: " : "Punti: ";
            }

            if (currentLevel === 6) {
                heartsEl.style.fontSize = "16px";
                heartsEl.innerText = "💀 MORTE IMPROVVISA";
                esatteEl.innerText = esatte + " / " + levelDb.length;
                let pct = levelDb.length > 0 ? ((esatte / levelDb.length) * 100).toFixed(1) : 0;
                puntiEl.innerText = pct + "%";
                return;
            }

	    if (currentLevel === 8) {
                heartsEl.style.fontSize = "16px";
                heartsEl.innerText = "🎯 MODALITÀ VENDETTA";
                esatteEl.innerText = esatte;
                puntiEl.parentNode.style.display = "none";
                document.getElementById("header").style.borderBottom = "3px solid #ff9800";
                return;
            } else {
                puntiEl.parentNode.style.display = "inline";
                document.getElementById("header").style.borderBottom = "none";
            }

            let cuoriStringa = "";
            let currentMaxVite = customConfig.vite > 5 ? customConfig.vite : maxVite;
            
            if (vite > 5) heartsEl.style.fontSize = "16px";
            else heartsEl.style.fontSize = "26px";

            let loopCount = Math.max(vite, currentMaxVite);
            for(let i=0; i<vite; i++) cuoriStringa += "❤️";
            for(let i=vite; i<loopCount; i++) cuoriStringa += "🖤";
            
            heartsEl.innerText = cuoriStringa;
            esatteEl.innerText = esatte;
            puntiEl.innerText = punteggio;
        }

        function popolaGameOver(isVictory = false) {
            if (gameOverScreen.style.display === "flex") return; 
            
            clearAutoSave();
            playSound(isVictory ? "vittoria" : "sconfitta");
            
            document.body.style.overscrollBehavior = "auto";
            
            document.getElementById("header").style.display = "none";
            document.getElementById("question").style.display = "none";
            document.getElementById("input-area").style.display = "none";
            bandieraContainer.style.display = "none";
            timerContainer.style.display = "none";
            comboTracker.style.display = "none";
            errPanel.style.display = "none";
            homeBtn.style.display = "none"; 
            
            gameOverScreen.style.display = "flex";
                       
            let avgTime = totalAnswersSubmitted > 0 ? (totalActiveTimeMs / totalAnswersSubmitted / 1000).toFixed(1) : "0.0";
            let avgTimeFloat = parseFloat(avgTime);
            let validAvgTime = (esatte >= 5) ? avgTimeFloat : 0;
            
            document.getElementById("final-avg-time").innerText = avgTime + "s";
            
            let tTimeSecUI = totalActiveTimeMs / 1000;
            let minAttivi = Math.floor(tTimeSecUI / 60);
            let secAttivi = (tTimeSecUI % 60).toFixed(1);
            let strTempoTotale = minAttivi > 0 ? `${minAttivi}m ${secAttivi}s` : `${secAttivi}s`;

            // --- 1. PREPARAZIONE DATI PER IL LOG E I BADGE ---
            for (let chiave in nazioniIgnorateCount) {
                if (nazioniDigitateCount[chiave] && nazioniDigitateCount[chiave] > 0) {
                    delete nazioniIgnorateCount[chiave];
                }
            }

            // GESTIONE SERIE CONSECUTIVE GLOBALI (L1-L4, L7)
            let nationStreaks = JSON.parse(localStorage.getItem('geoQuizNationStreaks')) || {};
            let maxPendolare = 0;
            let maxRotta = 0;

            if ((currentLevel >= 1 && currentLevel <= 4) || currentLevel === 7) {
                // Azzera le serie delle nazioni NON usate / NON ignorate in questa partita
                for (let sigla in nationStreaks) {
                    if (!nazioniDigitateCount[sigla]) nationStreaks[sigla].inserted = 0;
                    if (!nazioniIgnorateCount[sigla]) nationStreaks[sigla].ignored = 0;
                }
                for (let sigla in nazioniDigitateCount) {
                    if (!nationStreaks[sigla]) nationStreaks[sigla] = { inserted: 0, ignored: 0 };
                    nationStreaks[sigla].inserted++;
                    nationStreaks[sigla].ignored = 0;
                    if (nationStreaks[sigla].inserted > maxPendolare) maxPendolare = nationStreaks[sigla].inserted;
                }
                for (let sigla in nazioniIgnorateCount) {
                    if (!nationStreaks[sigla]) nationStreaks[sigla] = { inserted: 0, ignored: 0 };
                    nationStreaks[sigla].ignored++;
                    nationStreaks[sigla].inserted = 0;
                    if (nationStreaks[sigla].ignored > maxRotta) maxRotta = nationStreaks[sigla].ignored;
                }
                localStorage.setItem('geoQuizNationStreaks', JSON.stringify(nationStreaks));
            }

            let allUsate = Object.keys(nazioniDigitateCount).map(chiave => {
                let n = globalDb.find(c => c.sigla === chiave || c.nome === chiave);
                return { nome: n ? n.nome : chiave, count: nazioniDigitateCount[chiave], sigla: n ? n.sigla : chiave };
            }).sort((a, b) => b.count - a.count);
            let sortedUsate = allUsate.slice(0, 5);
            let logUsate = allUsate.slice(0, 20);
            
            let allIgnorate = Object.keys(nazioniIgnorateCount).map(chiave => {
                let n = globalDb.find(c => c.sigla === chiave || c.nome === chiave);
                return { nome: n ? n.nome : chiave, count: nazioniIgnorateCount[chiave], sigla: n ? n.sigla : chiave };
            }).sort((a, b) => b.count - a.count);
            let sortedIgnorate = allIgnorate.slice(0, 5); 
            let logIgnorate = allIgnorate.slice(0, 20);

            let maxVoloDiLinea = Object.keys(nazioniDigitateCount).length > 0 ? Math.max(...Object.values(nazioniDigitateCount)) : 0;
            let maxBlacklist = Object.keys(nazioniIgnorateCount).length > 0 ? Math.max(...Object.values(nazioniIgnorateCount)) : 0;
            let top1UsataVal = sortedUsate.length > 0 ? sortedUsate[0].count : 0;
            let top1IgnorataVal = sortedIgnorate.length > 0 ? sortedIgnorate[0].count : 0;

            // Calcolo Badge Logico
            let stringaBadgeLog = "Nessuno";
            let earned = [];
            if (typeof window.checkBadges === 'function') {
                earned = window.checkBadges({
                    currentLevel: currentLevel,
                    esatte: (currentLevel === 8 ? Math.min(esatte, logQuestionCounter) : esatte),
                    isVictory: (isVictory || endlessVittoriaSbloccata),
                    debitiIniziali: window.initialDebtsCount || 0,
                    debitiRimasti: debiti.length,
                    bestStreak: bestStreak,
                    avgTime: validAvgTime,
                    fotofinish: fotofinishCount,
                    grazie: grazieRicevuteCount,
                    cuori: Math.floor(punteggio / 750),
                    domandeTotali: logQuestionCounter,
                    hasDejavu: (dejavuPenalties > 0),
		    forcedMalusCount: forcedMalusCount,
                    erroriTotali: erroriCommessi.length,
                    bestStreakOneLife: bestStreakOneLife,
                    punteggio: punteggio,
                    maxVoloDiLinea: maxVoloDiLinea,
                    maxBlacklist: maxBlacklist,
                    top1UsataVal: top1UsataVal,
                    top1IgnorataVal: top1IgnorataVal,
                    maxPendolare: maxPendolare,
                    maxRotta: maxRotta,
                    nazioniDigitate: Object.keys(nazioniDigitateCount),
                    nazioniDigitateCount: nazioniDigitateCount,
                    totaleNazioni: levelDb.length,
                    sprintBombaExtremis: window.sprintBombaExtremis || 0,
                    maxSerieFulminea: window.maxSerieFulminea || 0,
                    risposteEsotiche: (window.audaceNamesCount || 0) // Contatore che devi creare se vuoi Mete Esotiche
                });
                
                if (earned && earned.length > 0) {
                     stringaBadgeLog = earned.map(b => {
                         let livelloT = b.tier === 4 ? "Speciale" : (b.tier === 3 ? "Oro" : (b.tier === 2 ? "Argento" : "Bronzo"));
                         return `${BADGE_INFO[b.id].title} (${livelloT})`;
                     }).join(", ");
                }
            }

            // --- 2. COSTRUZIONE STRINGA LOG FINALE ---
            debugGameLog += "========================================\n";
            debugGameLog += "[STATISTICHE FINALI PARTITA]\n";
            debugGameLog += "Esito: " + (isVictory ? "🏆 VITTORIA" : "💀 GAME OVER") + "\n";
            
            if (currentLevel === 6) {
                let pct = levelDb.length > 0 ? ((esatte / levelDb.length) * 100).toFixed(1) : 0;
                if (isVictory) debugGameLog += "Esatte: COMPLETAMENTO TOTALE (" + esatte + " su " + levelDb.length + ")\n";
                else debugGameLog += "Esatte: " + esatte + " su " + levelDb.length + " (" + pct + "%)\n";
            } else if (currentLevel === 8) {
                let safeEsatte = Math.min(esatte, logQuestionCounter);
                debugGameLog += "Esatte: " + safeEsatte + " su " + logQuestionCounter + "\n";
            } else {
                debugGameLog += "Punteggio: " + punteggio + " | Esatte: " + esatte + " su " + logQuestionCounter + " | Serie Max: " + bestStreak + "\n";
            }
            
            debugGameLog += "Tempo Medio di Risposta: " + avgTime + "s | Tempo di Gioco Attivo: " + strTempoTotale + "\n";
            if (currentLevel === 4 || (currentLevel === 5 && customConfig.timer)) {
                debugGameLog += "Salvataggi al Fotofinish: " + fotofinishCount + " | Grazie Ricevute: " + grazieRicevuteCount + "\n";
            }
            if (currentLevel !== 0 && currentLevel !== 6 && currentLevel !== 8) {
                debugGameLog += "Top 20 Usate: " + (logUsate.length > 0 ? logUsate.map(u => u.nome + " (" + u.count + ")").join(", ") : "Nessuna") + "\n";
                debugGameLog += "Top 20 Ignorate: " + (logIgnorate.length > 0 ? logIgnorate.map(i => i.nome + " (" + i.count + ")").join(", ") : "Nessuna") + "\n";
            }
            debugGameLog += "Trofei Sbloccati: " + stringaBadgeLog + "\n";
            debugGameLog += "========================================\n";

            // --- 3. AGGIORNAMENTO STATISTICHE GLOBALI (Il Log qui è completo!) ---
            let isNewRecord = false;
            if (currentLevel !== 8) {
                if (!statsByLevel[currentLevel]) {
                    statsByLevel[currentLevel] = { plays: 0, bestScore: 0, bestStreak: 0, bestAvgTime: 0, fotofinish: 0, grazie: 0 };
                }
                
                globalPlays++;
                statsByLevel[currentLevel].plays++;
                
                if (currentLevel === 6) {
                    let pKey = configL6.bacino + "_" + configL6.argomento;
                    if (!statsByLevel[6].progress) statsByLevel[6].progress = { sprint_bandiere: 0, sprint_stati: 0, sprint_capitali: 0, onu_bandiere: 0, onu_stati: 0, onu_capitali: 0, totale_bandiere: 0, totale_stati: 0, totale_capitali: 0 };
                    if (esatte > (statsByLevel[6].progress[pKey] || 0)) statsByLevel[6].progress[pKey] = esatte;
                }
                   
                if (punteggio > statsByLevel[currentLevel].bestScore && punteggio > 0) {
                    statsByLevel[currentLevel].bestScore = punteggio;
                    isNewRecord = true;
                }
                if (bestStreak > statsByLevel[currentLevel].bestStreak) statsByLevel[currentLevel].bestStreak = bestStreak;
                
                if (validAvgTime > 0) {
                    if (statsByLevel[currentLevel].bestAvgTime === 0 || validAvgTime < statsByLevel[currentLevel].bestAvgTime) {
                        statsByLevel[currentLevel].bestAvgTime = validAvgTime;
                    }
                }
                
                let gameRecord = {
                    date: new Date().toLocaleString(),
                    punteggio: punteggio,
                    esatte: esatte,
                    log: debugGameLog
                };
                if (!recentGamesHistory[currentLevel]) recentGamesHistory[currentLevel] = []; 
                recentGamesHistory[currentLevel].unshift(gameRecord); 
                if (recentGamesHistory[currentLevel].length > 5) recentGamesHistory[currentLevel].pop(); 
                
                if (currentLevel === 4 || (currentLevel === 5 && customConfig.timer)) { 
                    statsByLevel[currentLevel].fotofinish += fotofinishCount;
                    statsByLevel[currentLevel].grazie += grazieRicevuteCount;
                }

                if (currentLevel !== 0 && currentLevel !== 5 && currentLevel !== 6) {
                    if (punteggio > allTimeBestScore) allTimeBestScore = punteggio;
                    if (bestStreak > allTimeBestStreak) allTimeBestStreak = bestStreak;
                    if (validAvgTime > 0) {
                        if (typeof window.allTimeBestAvgTime === 'undefined') window.allTimeBestAvgTime = 0;
                        if (window.allTimeBestAvgTime === 0 || validAvgTime < window.allTimeBestAvgTime) {
                            window.allTimeBestAvgTime = validAvgTime;
                        }
                    }
                    allTimeFotofinish += fotofinishCount;
                    allTimeGrazie += grazieRicevuteCount;
                    for (let sigla in nazioniDigitateCount) { allTimeNazioniCount[sigla] = (allTimeNazioniCount[sigla] || 0) + nazioniDigitateCount[sigla]; }
                    for (let sigla in nazioniIgnorateCount) { allTimeNazioniIgnorate[sigla] = (allTimeNazioniIgnorate[sigla] || 0) + nazioniIgnorateCount[sigla]; }
                }
                
                saveStats(); 
            }

            // --- 4. RENDER DELLA SCHERMATA VISIVA UI ---
            let badge = document.getElementById("new-record-badge");
            if(isNewRecord) badge.style.display = "block";
            else badge.style.display = "none";

            let rowTempoTot = document.getElementById("stat-tempo-totale");
            if (!rowTempoTot) {
                rowTempoTot = document.createElement("div");
                rowTempoTot.id = "stat-tempo-totale";
                rowTempoTot.style.fontSize = "16px";
                document.getElementById("game-over-stats").appendChild(rowTempoTot);
            }
            rowTempoTot.innerHTML = `⏳ Tempo totale: <strong style="color:#ffd700;">${strTempoTotale}</strong>`;

            let statRow = document.getElementById("game-over-stats").firstElementChild;
            let streakRow = document.getElementById("final-streak").parentNode;

            if (currentLevel === 6) {
                let pct = levelDb.length > 0 ? ((esatte / levelDb.length) * 100).toFixed(1) : 0;
                statRow.innerHTML = `Hai indovinato <strong class="score-highlight">${esatte}</strong> nazioni su <strong class="score-highlight">${levelDb.length}</strong> (${pct}%).`;
                streakRow.style.display = "none"; 
                rowTempoTot.style.display = "block"; 
            } else if (currentLevel === 8) {
                let safeEsatte = Math.min(esatte, logQuestionCounter);
                statRow.innerHTML = `Hai risposto correttamente a <strong class="score-highlight">${safeEsatte}</strong> domande di recupero.`;
                streakRow.style.display = "none"; 
                rowTempoTot.style.display = "block"; 
            } else {
                statRow.innerHTML = `Hai totalizzato <strong class="score-highlight" id="final-score">${punteggio}</strong> punti con <strong id="final-esatte">${esatte}</strong> risposte esatte.`;
                streakRow.style.display = "block"; 
                document.getElementById("final-streak").innerText = bestStreak;
                rowTempoTot.style.display = "none"; 
            }

            document.getElementById("final-fotofinish").innerText = fotofinishCount;
            document.getElementById("final-grazie").innerText = grazieRicevuteCount;
            if (currentLevel === 4 || (currentLevel === 5 && customConfig.timer)) {
                document.getElementById("stat-fotofinish-row").style.display = "block";
                document.getElementById("stat-grazie-row").style.display = "block";
            } else {
                document.getElementById("stat-fotofinish-row").style.display = "none";
                document.getElementById("stat-grazie-row").style.display = "none";
            }

            const titleEl = document.getElementById("game-over-title");
            const msgEl = document.getElementById("game-over-msg");
            
            if (isVictory) {
                if (currentLevel === 6) {
                    if (configL6.bacino === 'sprint') {
                        titleEl.innerText = "SCATTO VINCENTE!";
                        titleEl.style.color = "#2196f3"; 
                        msgEl.innerHTML = "Ottimo riscaldamento, ma il mondo è ancora grande.<br>Prova il bacino ONU!";
                    } else if (configL6.bacino === 'onu') {
                        titleEl.innerText = "DOMINIO GLOBALE!";
                        titleEl.style.color = "#4caf50"; 
                        msgEl.innerHTML = "Hai riconosciuto ogni singolo Stato sovrano del pianeta.<br>Sei un vero geografo.";
                    } else {
                        titleEl.innerText = "LEGGENDA VIVENTE!";
                        titleEl.style.color = "#ffd700"; 
                        msgEl.innerHTML = "L'impresa è compiuta.<br>Hai dimostrato una padronanza geografica assoluta.";
                    }
                } else if (currentLevel === 8) {
                    if (debiti.length === 0) {
                        titleEl.innerText = "DEBITI AZZERATI!";
                        titleEl.style.color = "#ff9800"; 
                        msgEl.innerText = "Hai affrontato e superato tutti i tuoi punti deboli. Ottimo lavoro!";
                    } else {
                        titleEl.innerText = "SESSIONE CONCLUSA";
                        titleEl.style.color = "#ff9800"; 
                        msgEl.innerText = `Hai saldato alcune pendenze, ma ti restano ancora ${debiti.length} debiti per la prossima volta.`;
                    }
                } else {
                    titleEl.innerText = "VITTORIA!";
                    titleEl.style.color = "#4caf50"; 
                    msgEl.innerText = "Sei troppo bravo per questo livello, passa al prossimo!";
                }
            } else {
                if (currentLevel === 8) {
                    titleEl.innerText = "SESSIONE TERMINATA";
                    titleEl.style.color = "#ff9800";
                    msgEl.innerText = "Hai concluso questa sessione di recupero.";
                } else {
                    titleEl.innerText = "GAME OVER";
                    titleEl.style.color = "#f44336";
                    msgEl.innerText = "";
                }
            }

            errorLogEl.style.display = "block";
            errorLogEl.innerHTML = "";
            if (erroriCommessi.length === 0) {
                errorLogEl.innerHTML = "<p style='text-align:center; color:#4caf50;'>Nessun errore commesso! Sei stato perfetto.</p>";
            } else {
                let errorHtml = `<h3 style="color:#f44336; margin:0 0 15px 0; font-size:18px; text-transform:uppercase; text-align:center;">❌ RIEPILOGO ERRORI</h3>`;
                erroriCommessi.forEach(err => {
                    errorHtml += `<div class="error-item">
                                     <div class="error-q">${err.q}</div>
                                     <div class="error-user-input">${err.wrong}</div>
                                     <div class="error-valid-answers">${err.correct}</div>
                                 </div>`;
                });
                errorLogEl.innerHTML = errorHtml;
            }

            const buildMiniList = (arr, color) => {
                if (arr.length === 0) return `<p style="font-size:13px; color:#888;">Nessun dato</p>`;
                let h = `<div style="display:flex; flex-direction:column;">`;
                arr.forEach((sn, idx) => {
                    h += `<div class="top5-list-item">
                            <div class="top5-list-left">
                                <img src="GIF/${sn.sigla.toLowerCase()}.jpg" class="top5-list-img" onclick="openFlagModal(this.src)" onerror="this.style.display='none'" style="cursor:pointer;">
                                <span class="top5-list-name">${sn.nome.toUpperCase()}</span>
                            </div>
                            <span class="top5-list-count" style="color:${color};">${sn.count}</span>
                          </div>`;
                });
                return h + `</div>`;
            };

            let top5Container = document.getElementById("top5-nations");
            if (currentLevel !== 0 && currentLevel !== 6 && currentLevel !== 8 && (sortedUsate.length > 0 || sortedIgnorate.length > 0)) {
                let html = `<div style="display:flex; gap:15px; margin-top:10px;">
                                <div style="flex:1;">
                                    <h3 style="color:#4caf50; margin:0 0 10px 0; font-size:14px; text-transform:uppercase; text-align:center;">Top 5 Usate</h3>
                                    ${buildMiniList(sortedUsate, "#4caf50")}
                                </div>
                                <div style="flex:1;">
                                    <h3 style="color:#f44336; margin:0 0 10px 0; font-size:14px; text-transform:uppercase; text-align:center;">Top 5 Ignorate</h3>
                                    ${buildMiniList(sortedIgnorate, "#f44336")}
                                </div>
                            </div>`;
                top5Container.innerHTML = html;
                top5Container.style.display = "block";
            } else {
                top5Container.style.display = "none";
            }

            let logErroriEl = document.getElementById("error-log");
            let top5El = document.getElementById("top5-nations");
            
            [logErroriEl, top5El].forEach(el => {
                if(el) {
                    el.style.width = "100%";
                    el.style.maxWidth = "700px";
                    el.style.boxSizing = "border-box";
                    el.style.marginLeft = "auto";
                    el.style.marginRight = "auto";
                }
            });

            let containerBadges = document.getElementById("game-over-badges");
            if (!containerBadges) {
                containerBadges = document.createElement("div");
                containerBadges.id = "game-over-badges";
                containerBadges.className = "game-over-section";
                document.getElementById("top5-nations").after(containerBadges);
            }
            if (earned && earned.length > 0) {
                containerBadges.style.display = "block";
                containerBadges.innerHTML = window.renderBadgeNotification(earned);
            } else {
                containerBadges.style.display = "none";
            }

            if (voiceModeActive) {
                let txt = "";
                if (isVictory) {
                    if (currentLevel === 6) {
                        if (configL6.bacino === 'sprint') txt = "Ottimo lavoro. Hai dominato lo sprint senza commettere errori. Ma sei pronto per il mondo intero? ";
                        else if (configL6.bacino === 'onu') txt = "Eccezionale. Hai conquistato tutti gli Stati sovrani del mondo. La geografia non ha più segreti per te. ";
                        else txt = "Straordinario. Hai completato l'intero database. Nessun territorio al mondo ti è sconosciuto. Sei una leggenda vivente. ";
                    }
                    else if (currentLevel === 8) {
                        if (debiti.length === 0) txt = "Bravissimo. Hai eliminato tutti i tuoi errori storici. ";
                        else txt = "Sessione conclusa. Ti restano ancora dei debiti per la prossima volta. ";
                    }
                    else txt = "Vittoria! ";
                } else {
                    if (currentLevel === 8) txt = "Sessione di recupero terminata. ";
                    else txt = "Game over. ";
                }

                if (currentLevel === 6) {
                    txt += "Hai indovinato " + esatte + " nazioni su " + levelDb.length + ".";
                } else if (currentLevel === 8) {
                    let safeEsatte = Math.min(esatte, logQuestionCounter);
                    txt += "Hai risposto correttamente a " + safeEsatte + " domande.";
                } else {
                    txt += "Hai totalizzato " + punteggio + " punti con " + esatte + " risposte esatte.";
                }
                
                setTimeout(() => { 
                    parla(txt, function() {
                        let btn = document.getElementById("assistant-btn");
                        if(btn) btn.style.transform = "scale(1)";
                        isListening = false;
                    }); 
                }, 1000); 
            }
        }

	document.addEventListener("keydown", function(event) {
            if (document.getElementById("input-area").style.display !== "flex") return;

            if (event.key === "Enter") {
                if (document.getElementById("continua-btn").style.display === "block") {
                    continuaSfida();
                    event.preventDefault();
                } else if (nextBtn.style.display === "block") {
                    nextTurnMulti(); 
                    event.preventDefault(); 
                } else if (!inputEl.disabled && errPanel.style.display !== "flex") {
                    processaRisposta(); 
                    event.preventDefault();
                }
                return;
            }

            if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey && !inputEl.disabled) {
                if (document.activeElement !== inputEl) {
                    inputEl.focus();
                }
            }
        })

	window.terminaPartitaVolontaria = function(daVoce = false) {
            let conf = daVoce ? true : confirm("Vuoi davvero terminare la partita e salvare i tuoi record?");
            if (conf) {
                clearAutoSave();
                if (currentLevel === 4 || currentLevel === 6 || (currentLevel === 5 && customConfig.timer)) stopTimer();
                if (voiceModeActive) { try { assistantRec.stop(); isListening = false; } catch(e) {} }
                inputEl.disabled = true;
                popolaGameOver(false); 
                document.getElementById("game-over-title").innerText = "PARTITA CONCLUSA";
                document.getElementById("game-over-title").style.color = "#2196f3";
                document.getElementById("game-over-msg").innerHTML = "Hai terminato la sfida con onore. Ottimo allenamento!";
            }
        };
        
        // --- AVVIO SERVICE WORKER (PWA) ---
        let newWorker;

        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('sw.js').then(reg => {
                
                // 1. IL FIX: Se c'è GIÀ un aggiornamento bloccato in attesa da una sessione precedente, mostra subito il banner!
                if (reg.waiting) {
                    newWorker = reg.waiting;
                    document.getElementById('update-banner').style.display = 'block';
                }

                // 2. Se invece sta scaricando un aggiornamento ora, fai come sempre:
                reg.addEventListener('updatefound', () => {
                    newWorker = reg.installing;
                    newWorker.addEventListener('statechange', () => {
                        // Se c'è un aggiornamento scaricato e pronto, mostra il banner
                        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                            document.getElementById('update-banner').style.display = 'block';
                        }
                    });
                });
            });

            // Quando l'utente clicca il banner e il SW si aggiorna, ricarica la pagina
            let refreshing = false;
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                if (!refreshing) {
                    refreshing = true;
                    window.location.reload();
                }
            });
        }

        // Funzione chiamata dal click sul banner
        window.applyUpdate = function() {
            if (newWorker) {
                newWorker.postMessage('SKIP_WAITING');
            }
            document.getElementById('update-banner').style.display = 'none';
        }

// === ASSISTENTE VOCALE (HANDS-FREE) ===
let voiceModeActive = false;
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const SpeechGrammarList = window.SpeechGrammarList || window.webkitSpeechGrammarList;
let assistantRec = null;
let synth = window.speechSynthesis;
let wakeLock = null; 

// Funzione avanzata per impedire allo schermo di spegnersi
async function gestisciSchermo(attivo) {
    if (!('wakeLock' in navigator)) {
        console.log("WakeLock non supportato, uso fallback video silente.");
        // Fallback: crea un video invisibile in loop per tenere sveglio il sistema
        let hiddenVideo = document.getElementById("wakeLockFallback");
        if (attivo) {
            if (!hiddenVideo) {
                hiddenVideo = document.createElement("video");
                hiddenVideo.id = "wakeLockFallback";
                hiddenVideo.setAttribute("loop", "");
                hiddenVideo.setAttribute("playsinline", "");
                hiddenVideo.style.display = "none";
                hiddenVideo.src = "data:video/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEEQvOBCEKCQAR3ZWJtQoeBAkKGgQVF/4EBQvOBAUMqgQJTQ6CEPDxyYgAAwCAAAAABBIEAAIBBAAAARACBAAAAAAAAAAACQocBA1t/gQFDv4ELQaCCh4EBQ62BAUPOgQpD6wAAAAAAAH5/gQNDy4EIQ/OBA0PzgQhD9oEBQ+uCA4PPAQBBoIEPQw+BAEN9gQVDpIIBRZ2E4wAAkAAAAACBQwgAGb/DAAABAAABAAAABQIDAAEAAAMBAQAFAgMAAQAAAQEBAwMDBQUDBAQDAwMBAAAAAAAABAMAAAAAAAADAwAAAAAAQvWBAEJ2gQhC94EIQq+BAUMGgQFCwoEBQwyBAUKvgQFCr4EBQwyBAUKvgQFCwoEBQwKB"; // Video nero di 1 sec
                document.body.appendChild(hiddenVideo);
            }
            hiddenVideo.play().catch(e => console.log(e));
        } else if (hiddenVideo) {
            hiddenVideo.pause();
        }
        return; 
    } 
    
    try {
        if (attivo) {
            wakeLock = await navigator.wakeLock.request('screen');
            console.log("Schermo bloccato acceso (WakeLock API).");
        } else if (wakeLock !== null) {
            await wakeLock.release();
            wakeLock = null;
            console.log("Blocco schermo rilasciato.");
        }
    } catch (err) {
        console.log("Impossibile bloccare lo schermo:", err);
    }
}

// GESTIONE STANDBY: Mette in pausa il tempo e il timer se si abbassa l'app o si spegne lo schermo
let backgroundStartTime = 0;
document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "hidden") {
        backgroundStartTime = Date.now();
        if (timerState === "active") clearInterval(mainTimerInterval);
    } else if (document.visibilityState === "visible") {
        if (backgroundStartTime > 0) {
            let timeAway = Date.now() - backgroundStartTime;
            if (turnStartTime > 0) turnStartTime += timeAway; // Cancella il tempo in background dal timer della domanda
            
            if (timerState === "active") {
                timerState = "paused"; // Forza il motore a ricreare un intervallo pulito
                activateMainTimer();
            }
            backgroundStartTime = 0;
        }
        if (wakeLock !== null && voiceModeActive) {
            try { wakeLock = await navigator.wakeLock.request('screen'); } catch(e){}
        }
    }
});

function creaBottoneAssistente() {
    let oldBtn = document.getElementById("assistant-btn");
    if(oldBtn) oldBtn.remove();
    
    let btnAss = document.createElement("button");
    btnAss.id = "assistant-btn";
    btnAss.innerText = "🎙️";
    btnAss.title = "Modalità Assistente Vocale";
    btnAss.style.cssText = "position: fixed; left: 15px; top: 15px; background: transparent; border: none; font-size: 28px; cursor: pointer; padding: 5px; opacity: 0.5; z-index: 9999; transition: all 0.3s; filter: grayscale(100%);";
    
    btnAss.onclick = function() {
        if (!SpeechRecognition) {
            alert("Il tuo browser non supporta il riconoscimento vocale avanzato.");
            return;
        }
        
        if (!voiceModeActive) {
            // PRIMO CLICK: Accende il sistema e imposta l'alone verde
            voiceModeActive = true;
            this.style.filter = "grayscale(0%) drop-shadow(0px 0px 8px #4caf50)";
            this.style.opacity = "1";
            
            gestisciSchermo(true); // Tieni acceso lo schermo
            
            if (suoniAttivi) playSound("ding");

            parla("Modalità vocale attivata. Quale livello vuoi giocare? Pronuncia la parola livello, seguita dal numero.", function() {
                if (assistantRec && !isListening) {
                    window.innescaMicrofonoConDing();
                }
            });
        } else {
            // SECONDO CLICK: Spegne il microfono, zittisce la voce e torna in modalità manuale
            voiceModeActive = false;
            this.style.filter = "grayscale(100%)";
            this.style.opacity = "0.5";
            
            gestisciSchermo(false); // Rilascia il blocco dello schermo
            synth.cancel(); // Zittisce all'istante eventuali letture del robot in corso
            
            if (assistantRec) {
                try { assistantRec.stop(); } catch(e) {}
                isListening = false;
            }
            
            // Ripristina il placeholder testuale
            let inputEl = document.getElementById("answer-input");
            if (inputEl && inputEl.placeholder === "🎤 In ascolto...") {
                inputEl.placeholder = "Scrivi la risposta...";
            }
            
            // Se eravamo al Livello 0, rimette a posto la UI nascondendo l'input testuale
            if (currentLevel === 0 && document.getElementById("input-area").style.display === "flex") {
                if (inputEl) inputEl.style.display = "none";
            }
        }
    };
    document.body.appendChild(btnAss);
}

window.speechUtterances = []; // TRUCCO: Evita che il browser mobile cancelli la voce dalla RAM

// === LA FUNZIONE PARLA DINAMICA E IBRIDA ===
function parla(testo, callbackTermine, force = false, customSpeed = null) {
    if (!voiceModeActive && !force) return;
    synth.cancel(); 
    
    // Rimuove i tag HTML e gli asterischi dei nomi ufficiali
    let testoPulito = testo.replace(/<[^>]*>?/gm, '').replace(/\*/g, '');
    
    // 1. CORREZIONI FISSE PER TERMINI DI SISTEMA E CONTINENTI
    const correzioniGlobali = {
        "Asia": "Àsia",       
        "Oceania": "Oceània"
    };
    for (const [parola, pronuncia] of Object.entries(correzioniGlobali)) {
        let regex = new RegExp("\\b" + parola + "\\b", "gi");
        testoPulito = testoPulito.replace(regex, pronuncia);
    }
    
    // 2. FILTRO ALFABETO TELEFONICO (Infallibile per le singole lettere)
    testoPulito = testoPulito.replace(/\b(lettera |per )([A-Z])\b/g, (match, prefisso, lettera) => {
        const alfabetoTelefonico = {
            'A': 'Ancona', 'B': 'Bologna', 'C': 'Como', 'D': 'Domodossola', 'E': 'Empoli', 
            'F': 'Firenze', 'G': 'Genova', 'H': 'Hotel', 'I': 'Imola', 'J': 'Jolly', 
            'K': 'Koala', 'L': 'Livorno', 'M': 'Milano', 'N': 'Napoli', 'O': 'Otranto',
            'P': 'Padova', 'Q': 'Quadro', 'R': 'Rimini', 'S': 'Savona', 'T': 'Torino', 
            'U': 'Udine', 'V': 'Verona', 'W': 'Whisky', 'X': 'Xilofono', 'Y': 'Yogurt', 'Z': 'Zara'
        };
        return `${prefisso}${lettera}, come ${alfabetoTelefonico[lettera]}`;
    });

    // 3. INIEZIONE CORREZIONE FONETICA DAL DATABASE
    if (typeof globalDb !== 'undefined') {
        let sostituzioni = [];
        
        globalDb.forEach(n => {
            if (n.pronuncia_paese && n.pronuncia_paese.trim() !== "") {
                sostituzioni.push({ originale: n.nome.replace(/\*/g, ''), pronuncia: n.pronuncia_paese });
                n.alias_paese_ufficiali.forEach(alias => {
                    sostituzioni.push({ originale: alias.replace(/\*/g, ''), pronuncia: n.pronuncia_paese });
                });
            }
            if (n.pronuncia_capitale && n.pronuncia_capitale.trim() !== "") {
                sostituzioni.push({ originale: n.capitale.replace(/\*/g, ''), pronuncia: n.pronuncia_capitale });
                n.alias_capitale_ufficiali.forEach(alias => {
                    sostituzioni.push({ originale: alias.replace(/\*/g, ''), pronuncia: n.pronuncia_capitale });
                });
            }
        });

        // Ordine decrescente per lunghezza per impedire sovrascritture errate
        sostituzioni.sort((a, b) => b.originale.length - a.originale.length);

        sostituzioni.forEach(sost => {
            let testoEscaped = sost.originale.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
            let regex = new RegExp("(?<=^|[^a-zA-ZÀ-ÿ])" + testoEscaped + "(?=[^a-zA-ZÀ-ÿ]|$)", "gi");
            testoPulito = testoPulito.replace(regex, sost.pronuncia);
        });
    }

    let utterance = new SpeechSynthesisUtterance(testoPulito);
    utterance.lang = 'it-IT';
    
    if (customSpeed !== null) {
        utterance.rate = customSpeed;
    } else {
        utterance.rate = typeof voiceSpeed !== 'undefined' ? voiceSpeed : 1.0;
    }
    
    window.speechUtterances.push(utterance); 
    
    if (callbackTermine) {
        let callbackEseguita = false;
        let eseguiCallback = function() {
            if (!callbackEseguita) {
                callbackEseguita = true;
                callbackTermine();
            }
        };
        
        utterance.onend = eseguiCallback;
        utterance.onerror = eseguiCallback;
        
        let tempoDiLetturaStimato = (testoPulito.length * 85) + 1500; 
        setTimeout(eseguiCallback, tempoDiLetturaStimato);
    }
    
    synth.speak(utterance);
}

creaBottoneAssistente();

let isListening = false;

// Funzione globale accessibile ovunque per il DING
window.innescaMicrofonoConDing = function() {
    if (assistantRec && !isListening) {
        // SCUDO: Se il TTS sta ancora parlando, non innescare il microfono!
        if (window.speechSynthesis.speaking) return; 
        
        playSound("ding");
        setTimeout(() => { 
            try { assistantRec.start(); } catch(e) {} 
        }, 350); // Alzato da 250 a 350ms per dare tempo al DING di sfumare
    }
};

if (SpeechRecognition) {
    assistantRec = new SpeechRecognition();
    assistantRec.lang = 'it-IT';
    assistantRec.continuous = true;
    assistantRec.interimResults = true;

    try {
        if (SpeechGrammarList) {
            // Aggiunti i nuovi comandi alla grammatica del browser
            let paroleValide = ["livello zero", "livello 0", "livello uno", "livello 1", "livello due", "livello 2", "livello tre", "livello 3", "livello quattro", "livello 4", "livello cinque", "livello 5", "livello sei", "livello 6", "morte improvvisa", "senza mani", "livello senza mani", "ripeti", "mi arrendo", "arrendo", "termina partita", "termina", "recupero debiti", "livello recupero debiti"];
            globalDb.forEach(n => {
                paroleValide.push(n.nome.toLowerCase());
                if(n.capitale) paroleValide.push(n.capitale.toLowerCase());
                if(n.alias_paese) paroleValide = paroleValide.concat(n.alias_paese);
                if(n.alias_capitale) paroleValide = paroleValide.concat(n.alias_capitale);
            });
            paroleValide = paroleValide.map(p => p.replace(/['’]/g, ' '));
            
            let grammarList = new SpeechGrammarList();
            let grammar = '#JSGF V1.0; grammar geo; public  = ' + paroleValide.join(' | ') + ' ;';
            grammarList.addFromString(grammar, 1);
            assistantRec.grammars = grammarList;
        }
    } catch (e) {
        console.log("Grammatica chiusa ignorata dal browser.");
    }

    assistantRec.onstart = function() {
        isListening = true;
        let inputEl = document.getElementById("answer-input");
        if(inputEl) inputEl.placeholder = "🎤 In ascolto...";
        let btn = document.getElementById("assistant-btn");
        if(btn) btn.style.transform = "scale(1.2)";
    };

    assistantRec.onresult = function(event) {
        // 1. SCUDO ANTI-SPILLOVER: Ignora i frammenti audio se il turno è appena iniziato
        if (Date.now() - turnStartTime < 800) return;
        
        // 2. SCUDO ANTI-ECO: Se il robot sta ancora parlando in background, IGNORA QUALSIASI INPUT
        if (window.speechSynthesis.speaking) {
            console.log("Input ignorato: Il robot sta ancora parlando.");
            return;
        }

        let currentIdx = event.resultIndex;
        let parolaDetta = event.results[currentIdx][0].transcript.replace(/\.$/, '').trim().toLowerCase();

        // --- FIX RIPETIZIONI VOCALI A PAPPAGALLO (es. "belize belize" -> "belize") ---
        let matchRipetizione = parolaDetta.match(/^(.+?)\s+\1$/i);
        if (matchRipetizione && parolaDetta !== "pago pago") {
            parolaDetta = matchRipetizione[1].trim();
        }
        // ----------------------------------------------------------------------------
        
        // --- FIX SENSIBILITÀ PAROLE CORTE E RIMOZIONE ARTICOLI ---
        const paroleInutili = [
            "la risposta è ", "la risposta ", "risposta ", "capitale ", "nazione ", "paese ", "stato ", "è ", "dico ", "il ", "lo ", "la ", "l'", "i ", "gli ", "le "
        ];
        
        for (let filler of paroleInutili) {
            if (parolaDetta.startsWith(filler)) {
                parolaDetta = parolaDetta.substring(filler.length).trim();
                break; 
            }
        }
        
        let isFinal = event.results[currentIdx].isFinal;
        if (!isFinal) {
            // In ascolto in diretta: aggancia SOLO risposte valide e nuove durante il turno attivo
            let inputElTemp = document.getElementById("answer-input");
            let inPartita = document.getElementById("start-screen").style.display === "none"
                && inputElTemp && !inputElTemp.disabled
                && document.getElementById("next-btn").style.display !== "block"
                && document.getElementById("continua-btn").style.display !== "block"
                && !window.isTransitioning;

            if (!inPartita || !parolaDetta) return;

            // Se è già nella combo corrente, aspetta la frase finale (es. "Guinea" -> "Guinea-Bissau")
            if (comboInserted.map(s => s.toLowerCase()).includes(parolaDetta)) return;

            let testRes = checkSingleAnswer(parolaDetta, currentTurnData, currentLevel);
            if (testRes.isCorrect) {
                inputElTemp.value = parolaDetta;
                processaRisposta();
            }
            return;
        }

	// INTERCETTAZIONE MENU PRINCIPALE E LIVELLO SEGRETO
        if (document.getElementById("start-screen").style.display !== "none") {
            if (parolaDetta.includes("senza mani") || parolaDetta.includes("livello senza mani")) {
                parla("Livello segreto attivato. Nessuna distrazione visiva.", function() {
                    startGame(7);
                });
            }
            else if (parolaDetta.includes("livello zero") || parolaDetta.includes("livello 0")) startGame(0);
            else if (parolaDetta.includes("livello uno") || parolaDetta.includes("livello 1")) startGame(1);
            else if (parolaDetta.includes("livello due") || parolaDetta.includes("livello 2")) startGame(2);
            else if (parolaDetta.includes("livello tre") || parolaDetta.includes("livello 3")) startGame(3);
            else if (parolaDetta.includes("livello quattro") || parolaDetta.includes("livello 4")) startGame(4);
            else if (parolaDetta.includes("livello cinque") || parolaDetta.includes("livello 5")) {
                document.getElementById("start-screen").style.display = "none";
                document.getElementById("custom-setup-screen").style.display = "flex";
                parla("Configura la partita e premi inizia.");
            }
            else if (parolaDetta.includes("livello sei") || parolaDetta.includes("livello 6") || parolaDetta.includes("morte")) {
                document.getElementById("start-screen").style.display = "none";
                document.getElementById("l6-setup-screen").style.display = "flex";
                parla("Configura la morte improvvisa e premi inizia.");
            }
            else if (parolaDetta.includes("recupero debiti") || parolaDetta.includes("livello recupero debiti")) {
                if (debiti.length < 5) {
                    parla("Non hai abbastanza debiti da recuperare. Complimenti!", function() {
                        innescaMicrofonoConDing();
                    });
                } else {
                    parla("Modalità vendetta attivata. Riscattati.", function() {
                        startRecuperoGame();
                    });
                }
            }
            else {
                parla("Livello non riconosciuto. Pronuncia la parola Livello seguita dal numero.", function() {
                    innescaMicrofonoConDing();
                });
            }
            return; 
        }

        // --- INTERCETTAZIONE NUOVI COMANDI EXTRA IN PARTITA ---
        if (parolaDetta.includes("ripeti") || (parolaDetta.includes("domanda") && parolaDetta.length < 15)) {
            let wasTimerActive = (timerState === "active" || timerState === "reading");
            if (wasTimerActive) {
                stopTimer();
                timerContainer.style.display = "block";
                timerBar.style.backgroundColor = "#2196f3";
                timerStatus.innerText = "RILETTURA...";
            }
            
            // LUCCHETTO ANTI-FANTASMA: blocca il re-innesco multiplo mentre sta già leggendo
            if (window.speechSynthesis.speaking) return; 
            
            parla(currentTurnData.questionText, function() {
                if (wasTimerActive && !window.pendingDefeat) {
                    timerState = "reading"; 
                    activateMainTimer();
                }
                if (assistantRec && !isListening) { window.innescaMicrofonoConDing(); }
            });
            return;
        }

        if (parolaDetta.includes("mi arrendo") || parolaDetta === "arrendo") {
            surrenderTurn();
            return;
        }

	if (parolaDetta.includes("termina partita") || parolaDetta === "termina") {
            terminaPartitaVolontaria(true);
            return;
        }

        // Gestione risposte normali
        let inputEl = document.getElementById("answer-input");
        if(inputEl) inputEl.value = parolaDetta;
        
        if (document.getElementById("continua-btn").style.display === "block") {
            // IL FIX: Richiede l'intenzione esplicita, non basta un fruscio
            if (parolaDetta.includes("continua") || parolaDetta.includes("sfida")) continuaSfida();
        } else if (document.getElementById("next-btn").style.display === "block") {
            // L'auto-avanzamento ci pensa da solo. Se vuoi forzarlo a voce, devi dirlo.
            if (parolaDetta.includes("prossima") || parolaDetta.includes("avanti")) nextTurnMulti(); 
        } else if (inputEl && !inputEl.disabled) {
            processaRisposta(); 
        }
    };

    assistantRec.onend = function() {
        isListening = false;
        let inputEl = document.getElementById("answer-input");
        
        // IL PARACADUTE ANTI-SILENZIO ESTESO:
        let gameIsActive = document.getElementById("input-area").style.display === "flex" && inputEl && !inputEl.disabled;
        let continuaBtn = document.getElementById("continua-btn");
        let waitContinua = continuaBtn && continuaBtn.style.display === "block";
        let waitNext = document.getElementById("next-btn") && document.getElementById("next-btn").style.display === "block";
        let isStartScreen = document.getElementById("start-screen") && document.getElementById("start-screen").style.display === "flex";
        
        if (voiceModeActive && !window.speechSynthesis.speaking && (gameIsActive || waitContinua || isStartScreen) && !waitNext && !window.pendingDefeat && !window.pendingVictory) {
            // Riavvio ISTANTANEO E SILENZIOSO (per dare tempo extra anche nel menu)
            setTimeout(() => {
                try { assistantRec.start(); } catch(e) {}
            }, 250);
        } else {
            // Spegnimento effettivo se usciamo dalla partita
            if(inputEl && inputEl.placeholder === "🎤 In ascolto...") inputEl.placeholder = "Scrivi la risposta...";
            let btn = document.getElementById("assistant-btn");
            if(btn) btn.style.transform = "scale(1)";
        }
    };
    
    assistantRec.onerror = function(event) {
        console.log("Errore microfono: ", event.error);
        isListening = false;
        // In caso di errore "no-speech" (silenzio troppo lungo), il paracadute onend se ne occuperà
    };
}

// === FASE 3: AUTO-AVANZAMENTO VOCALE ===
if (!window.voiceHooksAdded) {
    window.voiceHooksAdded = true;

    // Helper dedicato SOLO al Livello 8: pesca max 3 risposte valide casuali escludendo le sigle vietate/già dette
    function getL8VoiceAlternatives(excludedSiglas = []) {
        if (!currentTurnData || !currentTurnData.validAnswersCache) return [];
        let pool = currentTurnData.validAnswersCache.filter((ans, idx) => {
            let sigla = currentTurnData.validSiglas ? currentTurnData.validSiglas[idx] : null;
            return !sigla || !excludedSiglas.includes(sigla);
        });
        if (pool.length === 0) return [];
        return [...pool]
            .sort(() => 0.5 - Math.random())
            .slice(0, 3)
            .map(ans => ans.split(" (")[0].replace(/\*/g, '').trim());
    }

    function getL8UsedSiglas() {
        if (currentLevel === 8 && currentTurnData && currentTurnData.debitoIndex !== undefined) {
            let deb = debiti[currentTurnData.debitoIndex];
            if (deb && deb.sigleUsate) return [...deb.sigleUsate];
        }
        return [];
    }

    // 0. Intercetta la resa del giocatore ("Mi arrendo")
    const origSurrenderTurn = surrenderTurn;
    surrenderTurn = function() {
        try { assistantRec.stop(); isListening = false; } catch(e) {} 
        let sigleVietateL8 = getL8UsedSiglas();
        let sigleGiaDetteTurno = [];
        if (comboInserted && comboInserted.length > 0) {
            comboInserted.forEach(ans => {
                let res = checkSingleAnswer(ans, currentTurnData, currentLevel);
                if (res.isCorrect && res.matchedCountry) sigleGiaDetteTurno.push(res.matchedCountry.sigla);
            });
        }
        origSurrenderTurn();
        if (voiceModeActive) {
            let incipit = "";
            if (currentLevel === 8) {
                let alts = getL8VoiceAlternatives([...sigleVietateL8, ...sigleGiaDetteTurno]);
                if (alts.length === 1) incipit = `Ti sei arreso. La risposta era ${alts[0]}.`;
                else if (alts.length > 1) incipit = `Ti sei arreso. Potevi dire: ${alts.join(", ")}.`;
                else incipit = "Ti sei arreso.";
            } else {
                let risposteNonDette = currentTurnData.validAnswersCache.filter((ans, index) => {
                    let sigla = currentTurnData.validSiglas ? currentTurnData.validSiglas[index] : null;
                    return !sigla || !sigleGiaDetteTurno.includes(sigla);
                });
                if (risposteNonDette.length === 0) risposteNonDette = currentTurnData.validAnswersCache;
                let rndAns = risposteNonDette[Math.floor(Math.random() * risposteNonDette.length)];
                let correctAns = rndAns.split(" (")[0]; 
                incipit = (risposteNonDette.length > 1) ? `Ti sei arreso. Una risposta valida era ${correctAns}.` : `Ti sei arreso. La risposta era ${correctAns}.`;
            }
            
            setTimeout(() => {
                if (window.pendingDefeat) {
                    parla(`${incipit} Partita terminata.`, function() {
                        setTimeout(() => nextTurnMulti(), 800);
                    });
                } else {
                    let testoVite = (currentLevel === 8) ? "" : (vite === 1 ? " Ti resta una vita." : ` Ti restano ${vite} vite.`);
                    parla(`${incipit}${testoVite}`, function() {
                        setTimeout(() => nextTurnMulti(), 1000);
                    });
                }
            }, 200);
        }
    };

    // 1. Intercetta gli errori standard
    const origFailStandard = failStandard;
    failStandard = function(wrongInput) {
        try { assistantRec.stop(); isListening = false; } catch(e) {}
        let sigleVietateL8 = getL8UsedSiglas(); // Salvate PRIMA del reset
        origFailStandard(wrongInput);
        if (voiceModeActive) {
            let incipit = "";
            if (currentLevel === 8) {
                let alts = getL8VoiceAlternatives(sigleVietateL8);
                if (alts.length === 1) incipit = `Sbagliato, era ${alts[0]}.`;
                else if (alts.length > 1) incipit = `Sbagliato, potevi dire: ${alts.join(", ")}.`;
                else incipit = "Sbagliato.";
            } else {
                let rndAns = currentTurnData.validAnswersCache[Math.floor(Math.random() * currentTurnData.validAnswersCache.length)];
                let correctAns = rndAns.split(" (")[0]; 
                if (currentLevel === 0 && currentTurnData.validAnswersCache.length > 0) {
                    correctAns = currentTurnData.validAnswersCache[0].split(" (")[0];
                }
                let numValide = currentTurnData.validAnswersCache.length;
                incipit = (numValide > 1) ? `Sbagliato, potevi dire: ${correctAns}.` : `Sbagliato, era ${correctAns}.`;
            }
            
            setTimeout(() => {
                if (window.pendingDefeat) {
                    parla(`${incipit} Game over.`, function() {
                        setTimeout(() => nextTurnMulti(), 800); 
                    });
                } else {
                    let testoVite = (currentLevel === 8) ? "" : (vite === 1 ? " Ti resta una vita." : ` Ti restano ${vite} vite.`);
                    parla(`${incipit}${testoVite}`, function() {
                        setTimeout(() => nextTurnMulti(), 1000); 
                    });
                }
            }, 200);
        }
    };

    // 2. Intercetta gli errori nelle combo multiple
    const origFailMulti = failMulti;
    failMulti = function(reason, wrongInput) {
        try { assistantRec.stop(); isListening = false; } catch(e) {}
        let sigleVietateL8 = getL8UsedSiglas(); // Salvate PRIMA del reset
        origFailMulti(reason, wrongInput);
        if (voiceModeActive) {
            let sigleIndovinate = [];
            comboInserted.forEach(ans => {
                let res = checkSingleAnswer(ans, currentTurnData, currentLevel);
                if (res.isCorrect) sigleIndovinate.push(res.matchedCountry.sigla);
            });

            let baseText = reason.includes("Tempo scaduto") ? "Tempo scaduto" : "Sbagliato";
            let incipit = "";

            if (currentLevel === 8) {
                let alts = getL8VoiceAlternatives([...sigleVietateL8, ...sigleIndovinate]);
                if (alts.length === 1) incipit = `${baseText}, era ${alts[0]}.`;
                else if (alts.length > 1) incipit = `${baseText}, potevi dire: ${alts.join(", ")}.`;
                else incipit = `${baseText}.`;
            } else {
                let risposteNonDette = currentTurnData.validAnswersCache.filter((ans, index) => {
                    let sigla = currentTurnData.validSiglas[index];
                    return !sigleIndovinate.includes(sigla);
                });
                if (risposteNonDette.length === 0) risposteNonDette = currentTurnData.validAnswersCache;
                let rndAns = risposteNonDette[Math.floor(Math.random() * risposteNonDette.length)];
                let correctAns = rndAns.split(" (")[0]; 
                let numValideRimanenti = risposteNonDette.length;
                incipit = (numValideRimanenti > 1) ? `${baseText}, potevi dire: ${correctAns}.` : `${baseText}, era ${correctAns}.`;
            }

            setTimeout(() => {
                if (window.pendingDefeat) {
                    parla(`${incipit} Game over.`, function() {
                        setTimeout(() => nextTurnMulti(), 800);
                    });
                } else {
                    let testoVite = (currentLevel === 8) ? "" : (vite === 1 ? " Ti resta una vita." : ` Ti restano ${vite} vite.`);
                    parla(`${incipit}${testoVite}`, function() {
                        setTimeout(() => nextTurnMulti(), 1000);
                    });
                }
            }, 200);
        }
    };

    // 3. Intercetta i successi delle COMBO (incluso Grazia da timeout e Fotofinish)
    const origEseguiValidazioneMultipla = eseguiValidazioneMultipla;
    eseguiValidazioneMultipla = function(isTimeout = false) {
        let esattePrima = esatte;
        let puntiPrima = punteggio;
        
        origEseguiValidazioneMultipla(isTimeout);
        
        if (voiceModeActive && !window.pendingVictory && !window.pendingDefeat) {
            let btnContinua = document.getElementById("continua-btn");
            if (btnContinua && btnContinua.style.display === "block") {
                setTimeout(() => parla("Traguardo raggiunto. Scegli se ritirarti o continuare."), 200);
                return;
            }

            if (esatte > esattePrima) {
                window.isTransitioning = true; 
                
                let puntiGuadagnati = punteggio - puntiPrima;
                let testoEsatto = (currentLevel === 6 || currentLevel === 8 || puntiGuadagnati === 0) ? "Esatto!" : `Esatto! Più ${puntiGuadagnati} punti.`;
                
                let badgeEl = document.getElementById("event-badge");
                let badgeTesto = (badgeEl && badgeEl.style.display !== "none") ? badgeEl.innerText.toLowerCase() : "";
                let frasiExtra = [];
                
                if (badgeTesto.includes("grazia")) testoEsatto = `Tempo scaduto, ma ti salva la grazia! Più ${puntiGuadagnati} punti.`;
                else {
                    if (badgeTesto.includes("fotofinish")) frasiExtra.push("Salvo al fotofinisc.");
                    if (badgeTesto.includes("audacia")) frasiExtra.push("Bonus audacia, punti raddoppiati.");
                    if (badgeTesto.includes("pigrizia") || badgeTesto.includes("déjà vu")) frasiExtra.push("Punteggio dimezzato per pigrizia.");
                }
                
                if (badgeTesto.includes("vita extra")) frasiExtra.push("Hai guadagnato una vita.");
                if (frasiExtra.length > 0) testoEsatto += " " + frasiExtra.join(" ");

                // SOLO LV 8: Legge fino a 3 alternative valide non inserite
                if (currentLevel === 8) {
                    let sigleIndovinate = [];
                    comboInserted.forEach(ans => {
                        let res = checkSingleAnswer(ans, currentTurnData, currentLevel);
                        if (res.isCorrect) sigleIndovinate.push(res.matchedCountry.sigla);
                    });
                    let alts = getL8VoiceAlternatives(sigleIndovinate);
                    if (alts.length === 1) testoEsatto += ` Un'altra risposta valida era ${alts[0]}.`;
                    else if (alts.length > 1) testoEsatto += ` Altre risposte valide erano: ${alts.join(", ")}.`;
                }
                
                setTimeout(() => {
                    parla(testoEsatto, function() {
                        setTimeout(() => nextTurnMulti(), 300);
                    });
                }, 150);
            }
        }
    };

    // 4. Intercetta le risposte corrette (Singole e accumulo)
    const origProcessaRisposta = processaRisposta;
    processaRisposta = function() {
        if (window.isTransitioning) return; 
        
        let esattePrima = esatte;
        let vitePrima = vite; 
        let comboPrima = comboInserted.length;
        let puntiPrima = punteggio; 
        let rawInputPrima = inputEl ? inputEl.value.trim().toLowerCase() : "";
        let sigleVietateL8 = getL8UsedSiglas();
        
        origProcessaRisposta(); 
        
        if (window.pendingVictory) {
                window.isTransitioning = true;
                setTimeout(() => {
                    parla("Straordinario, hai vinto!", function() {
                        setTimeout(() => nextTurnMulti(), 800);
                    });
                }, 200);
                return;
            }
            
            let btnContinua = document.getElementById("continua-btn");
            if (btnContinua && btnContinua.style.display === "block") {
                setTimeout(() => parla("Traguardo raggiunto. Scegli se ritirarti o continuare."), 200);
                return;
            }
            
            if (window.pendingDefeat) return; 
            if (vite < vitePrima) return; 

            let isMulti = (currentLevel === 4 || (currentLevel === 5 && currentTurnData.numReq > 1) || (currentLevel === 8 && currentTurnData.numReq > 1));

            // CASO 1: Domanda singola superata (NON COMBO)
            if (!isMulti && esatte > esattePrima) {
                window.isTransitioning = true; 
                
                let puntiGuadagnati = punteggio - puntiPrima;
                let testoEsatto = (currentLevel === 6 || currentLevel === 8 || puntiGuadagnati === 0) ? "Esatto!" : `Esatto! Più ${puntiGuadagnati} punti.`;
                
                let badgeEl = document.getElementById("event-badge");
                let badgeTesto = (badgeEl && badgeEl.style.display !== "none") ? badgeEl.innerText.toLowerCase() : "";
                let frasiExtra = [];
                
                if (badgeTesto.includes("grazia")) {
                    testoEsatto = (currentLevel === 6 || currentLevel === 8) ? "Tempo scaduto, ma ti salva la grazia!" : `Tempo scaduto, ma ti salva la grazia! Più ${puntiGuadagnati} punti.`;
                } else {
                    if (badgeTesto.includes("fotofinish")) frasiExtra.push("Salvo al fotofinisc.");
                    if (badgeTesto.includes("audacia")) frasiExtra.push("Bonus audacia, punti raddoppiati.");
                    if (badgeTesto.includes("pigrizia") || badgeTesto.includes("déjà vu")) frasiExtra.push("Punteggio dimezzato per pigrizia.");
                }
                
                if (badgeTesto.includes("vita extra")) frasiExtra.push("Hai guadagnato una vita.");
                if (frasiExtra.length > 0) testoEsatto += " " + frasiExtra.join(" ");

                // SOLO LV 8: Legge fino a 3 alternative valide escludendo quella appena data e le precedenti
                if (currentLevel === 8) {
                    let excluded = [...sigleVietateL8];
                    let resCheck = checkSingleAnswer(rawInputPrima, currentTurnData, currentLevel);
                    if (resCheck.isCorrect && resCheck.matchedCountry) {
                        excluded.push(resCheck.matchedCountry.sigla);
                    }
                    let alts = getL8VoiceAlternatives(excluded);
                    if (alts.length === 1) testoEsatto += ` Un'altra risposta valida era ${alts[0]}.`;
                    else if (alts.length > 1) testoEsatto += ` Altre risposte valide erano: ${alts.join(", ")}.`;
                }

                setTimeout(() => {
                    parla(testoEsatto, function() {
                        setTimeout(() => nextTurnMulti(), 300);
                    });
                }, 150);
                return;
            }

            // CASO 2: Stiamo accumulando risposte per una combo (non ancora finita)
            if (isMulti && comboInserted.length > comboPrima) {
                if (comboInserted.length === currentTurnData.numReq) return; 
                setTimeout(() => {
                    parla("Presa.", function() {
                        if (assistantRec && !isListening) { window.innescaMicrofonoConDing(); }
                    });
                }, 150);
                return;
            }

            // CASO 3: Fallback 
            if (assistantRec && !isListening) { window.innescaMicrofonoConDing(); }
        }
    };

    // 5. FIX MICROFONO: Spegne istantaneamente l'ascolto appena la parola è valida
    const origCheckSingleAnswer = checkSingleAnswer;
    checkSingleAnswer = function(inputStr, td, level) {
         let res = origCheckSingleAnswer(inputStr, td, level);
         if (res.isCorrect && voiceModeActive) { 
             try { assistantRec.stop(); isListening = false; } catch(e) {} 
         }
         return res;
    };

    // 6. PATCH GLOBALE VOCE: Sgancia l'avanzamento dai blocchi del Text-To-Speech su iOS/Android
    if (typeof parla !== 'undefined') {
        const origParla = parla;
        parla = function(testo, callback, force = false, customSpeed = null) {
            let callbackFired = false;
            let safeCallback = function() {
                if (!callbackFired) {
                    callbackFired = true;
                    if (callback) callback();
                }
            };
            
            origParla(testo, safeCallback, force, customSpeed);
            
            if (callback) {
                let tempoSicurezza = (testo.length * 80) + 1500;
                setTimeout(safeCallback, tempoSicurezza);
            }
        };
    }
}

// Controlla se c'è una partita in sospeso appena l'app si carica
setTimeout(() => {
    if (typeof checkAutoSave === 'function') checkAutoSave();
}, 400);

// --- FIX ESTRAZIONE LOG DI TEST (Scavalca lo storico globale) ---
window.scaricaLog = function() {
    if (!debugGameLog) {
        alert("Nessun log disponibile per questa partita.");
        return;
    }
    let blob = new Blob([debugGameLog], { type: "text/plain" });
    let link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    let d = new Date();
    let ds = d.toLocaleDateString('it-IT').replace(/\//g, '-') + "_" + d.toTimeString().split(' ')[0].replace(/:/g, '-');
    link.download = `GeoQuiz_Log_L${currentLevel}_${ds}.txt`;
    link.click();
};