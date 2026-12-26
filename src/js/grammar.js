// ============================================================
// ScribeMD - correction hors-ligne dans le navigateur (Grammalecte)
// ============================================================
// Le moteur Grammalecte (GPLv3) tourne dans un Web Worker local : aucune
// requete reseau apres le premier chargement, aucun serveur requis. C'est ce
// qui permet de corriger du texte quand ni le Pi ni le PC ne sont disponibles.
//
// API : checkLocally(text) -> [{ offset, length, message, replacements, rule }]

let worker = null;
let readyPromise = null;
let requestSeq = 0;
const pending = new Map();

function baseUrl() {
    // Le worker resout ses chemins depuis cette base (doit finir par /)
    return new URL('grammar/', window.location.href).href;
}

function handleMessage(event) {
    const msg = event.data || {};
    if (msg.sActionDone === 'init') {
        const entry = pending.get('init');
        if (entry) {
            pending.delete('init');
            if (msg.bError) {
                entry.reject(new Error('Initialisation du correcteur impossible'));
            } else {
                entry.resolve(true);
            }
        }
        return;
    }
    const id = msg.oInfo && msg.oInfo.mdId;
    if (id === undefined) return;
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    if (msg.bError) {
        entry.reject(new Error((msg.result && msg.result.sMessage) || 'Erreur du correcteur'));
    } else {
        entry.resolve(msg.result);
    }
}

function ensureWorker() {
    if (readyPromise) return readyPromise;

    readyPromise = new Promise(function (resolve, reject) {
        try {
            worker = new Worker(new URL('grammar/worker.js', window.location.href));
        } catch (error) {
            reject(error);
            return;
        }
        worker.onmessage = handleMessage;
        worker.onerror = function (event) {
            reject(new Error('Correcteur local : ' + (event && event.message ? event.message : 'erreur inconnue')));
        };
        pending.set('init', { resolve: resolve, reject: reject });
        worker.postMessage({
            sCommand: 'init',
            oParam: { sExtensionPath: baseUrl(), dOptions: null, sContext: 'JavaScript' },
            oInfo: { mdId: 'init' }
        });
    });

    return readyPromise;
}

function parseParagraph(paragraph) {
    return new Promise(function (resolve, reject) {
        const id = ++requestSeq;
        pending.set(id, { resolve: resolve, reject: reject });
        worker.postMessage({
            sCommand: 'parseAndSpellcheck1',
            oParam: { sText: paragraph, sCountry: 'FR', bDebug: false, bContext: false },
            oInfo: { mdId: id }
        });
    });
}

// Grammalecte renvoie des objets :
//   grammatical : { nStart, nEnd, sMessage, aSuggestions, sRuleId, sLineId, ... }
//   orthographe : { sValue, nStart, nEnd, aSuggestions }
// (les anciennes versions renvoyaient des tableaux : on accepte les deux)
function toRange(err, isSpell) {
    if (!err) return null;

    let start, end, message, suggestions, rule;

    if (Array.isArray(err)) {
        if (isSpell) {
            start = Number(err[1]) || 0;
            end = Number(err[2]) || 0;
            message = 'Mot inconnu : ' + String(err[0] || '');
            suggestions = err[3];
            rule = 'SPELL';
        } else {
            start = Number(err[0]) || 0;
            end = Number(err[1]) || 0;
            message = String(err[2] || 'Erreur');
            suggestions = err[3];
            rule = String(err[4] || '');
        }
    } else {
        start = Number(err.nStart !== undefined ? err.nStart : (err.offset || 0));
        end = Number(err.nEnd !== undefined ? err.nEnd : (start + (err.length || 1)));
        message = String(err.sMessage || err.message || (isSpell ? ('Mot inconnu : ' + (err.sValue || '')) : 'Erreur'));
        suggestions = err.aSuggestions || err.suggestions || err.replacements || [];
        rule = String(err.sRuleId || err.rule || (isSpell ? 'SPELL' : ''));
    }

    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;

    return {
        offset: start,
        length: end - start,
        message: message,
        replacements: Array.isArray(suggestions) ? suggestions.slice(0, 5).map(String) : [],
        rule: rule
    };
}

function mapErrors(result) {
    const out = [];
    (result.aGrammErr || []).forEach(function (err) {
        const mapped = toRange(err, false);
        if (mapped) out.push(mapped);
    });
    (result.aSpellErr || []).forEach(function (err) {
        const mapped = toRange(err, true);
        if (mapped) out.push(mapped);
    });
    return out;
}

export async function checkLocally(text) {
    await ensureWorker();

    const results = [];
    // On decoupe comme Grammalecte (saute de ligne) en gardant les decalages.
    const parts = String(text || '').split('\n');
    let base = 0;

    for (const part of parts) {
        if (part.trim() !== '') {
            const result = await parseParagraph(part);
            if (result) {
                mapErrors(result).forEach(function (err) {
                    results.push(Object.assign({}, err, { offset: base + err.offset }));
                });
            }
        }
        base += part.length + 1;
    }

    // Tri par position, comme LanguageTool
    results.sort(function (a, b) { return a.offset - b.offset; });
    return results;
}

export function isLocalEngineReady() {
    return readyPromise !== null;
}
