// ==========================================================================
// AeroCalc - Premium Calculator Application Logic
// ==========================================================================

document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const historyRow = document.getElementById('display-history');
    const inputElement = document.getElementById('display-input');
    const previewElement = document.getElementById('display-preview');
    const previewRow = previewElement.parentElement;
    
    const keysPad = document.querySelector('.calculator-pad');
    
    // Controls
    const historyToggle = document.getElementById('history-toggle');
    const historyClose = document.getElementById('history-close');
    const historyDrawer = document.getElementById('history-drawer');
    const historyList = document.getElementById('history-list');
    const clearHistoryBtn = document.getElementById('clear-history');
    
    const soundToggle = document.getElementById('sound-toggle');
    const soundIconOn = document.getElementById('sound-icon-on');
    const soundIconOff = document.getElementById('sound-icon-off');
    
    const themeButtons = document.querySelectorAll('.theme-btn');
    const toastContainer = document.getElementById('toast-container');

    // Calculator State variables
    let mainExpression = ''; // Visual expression containing visual operators (＋, －, ×, ÷)
    let justCalculated = false;
    let calculationHistory = JSON.parse(localStorage.getItem('aerocalc_history')) || [];
    let soundEnabled = JSON.parse(localStorage.getItem('aerocalc_sound')) !== false; // default true
    
    // Web Audio API Setup
    let audioCtx = null;

    // Initialize App States
    initThemes();
    initSoundUI();
    updateDisplay();
    renderHistory();

    // ==========================================================================
    // Theme Management
    // ==========================================================================
    function initThemes() {
        const savedTheme = localStorage.getItem('aerocalc_theme') || 'dark';
        document.documentElement.setAttribute('data-theme', savedTheme);
        
        themeButtons.forEach(btn => {
            if (btn.getAttribute('data-theme-target') === savedTheme) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
            
            btn.addEventListener('click', (e) => {
                const targetTheme = btn.getAttribute('data-theme-target');
                document.documentElement.setAttribute('data-theme', targetTheme);
                localStorage.setItem('aerocalc_theme', targetTheme);
                
                themeButtons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                playClickSound();
            });
        });
    }

    // ==========================================================================
    // Sound FX Synthesis (Web Audio API)
    // ==========================================================================
    function initSoundUI() {
        if (soundEnabled) {
            soundIconOn.classList.remove('hidden');
            soundIconOff.classList.add('hidden');
        } else {
            soundIconOn.classList.add('hidden');
            soundIconOff.classList.remove('hidden');
        }

        soundToggle.addEventListener('click', () => {
            soundEnabled = !soundEnabled;
            localStorage.setItem('aerocalc_sound', JSON.stringify(soundEnabled));
            
            if (soundEnabled) {
                soundIconOn.classList.remove('hidden');
                soundIconOff.classList.add('hidden');
                // Quick sound confirmation
                playClickSound();
            } else {
                soundIconOn.classList.add('hidden');
                soundIconOff.classList.remove('hidden');
            }
        });
    }

    function playClickSound() {
        if (!soundEnabled) return;
        try {
            if (!audioCtx) {
                audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            }
            if (audioCtx.state === 'suspended') {
                audioCtx.resume();
            }
            
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            
            // Mechanical high-pitched tap sound
            osc.type = 'sine';
            osc.frequency.setValueAtTime(1400, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(120, audioCtx.currentTime + 0.035);
            
            gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.035);
            
            osc.start();
            osc.stop(audioCtx.currentTime + 0.035);
        } catch (e) {
            console.warn("Audio play blocked/failed:", e);
        }
    }

    // ==========================================================================
    // Core Calculator Arithmetic & Parser
    // ==========================================================================
    
    // Safety precision formatter (prevents floating point errors like 0.1 + 0.2)
    function formatResult(value) {
        if (isNaN(value)) return 'Error';
        if (!isFinite(value)) return 'Cannot divide by zero';
        
        // Remove floating point rounding anomalies
        let result = Number(value.toPrecision(12));
        
        // Convert to string and strip unnecessary scientific notation if standard float fits
        // But keep scientific notation for extremely large/small values
        if (Math.abs(result) >= 1e12 || (Math.abs(result) > 0 && Math.abs(result) < 1e-11)) {
            return result.toExponential(6).replace(/e\+/, 'e');
        }
        
        return result.toString();
    }

    // Custom Tokenizer
    function tokenize(str) {
        const tokens = [];
        let numberBuffer = '';
        
        for (let i = 0; i < str.length; i++) {
            const char = str[i];
            
            const isDigit = (char >= '0' && char <= '9') || char === '.';
            
            // Check for negative signs acting as unary negation
            // '-' is unary if:
            // 1. It is at the beginning of the string
            // 2. It is preceded by another operator (+, -, *, /)
            const isUnaryMinus = char === '-' && (
                tokens.length === 0 || 
                ['+', '-', '*', '/'].includes(tokens[tokens.length - 1])
            ) && numberBuffer === '';
            
            if (isDigit || isUnaryMinus) {
                numberBuffer += char;
            } else if (['+', '-', '*', '/'].includes(char)) {
                if (numberBuffer !== '') {
                    tokens.push(parseFloat(numberBuffer));
                    numberBuffer = '';
                }
                tokens.push(char);
            }
        }
        if (numberBuffer !== '') {
            tokens.push(parseFloat(numberBuffer));
        }
        return tokens;
    }

    // Evaluator following operator precedence (MDAS)
    function evaluateExpression(expressionStr) {
        // Sanitize string from spaces and visual symbols to pure computer characters
        let expr = expressionStr.replace(/\s+/g, '')
                                .replace(/×/g, '*')
                                .replace(/÷/g, '/')
                                .replace(/−/g, '-');
        
        if (expr === '') return 0;
        
        let tokens = tokenize(expr);
        if (tokens.length === 0) return 0;
        
        // If the expression ends with an operator, pop it for real-time preview evaluation
        if (['+', '-', '*', '/'].includes(tokens[tokens.length - 1])) {
            tokens.pop();
        }
        
        if (tokens.length === 0) return 0;
        
        // Pass 1: Multiplication and Division
        for (let i = 0; i < tokens.length; i++) {
            if (tokens[i] === '*' || tokens[i] === '/') {
                const op = tokens[i];
                const left = tokens[i - 1];
                const right = tokens[i + 1];
                
                if (left === undefined || right === undefined) {
                    throw new Error("Syntax Error");
                }
                
                let res;
                if (op === '*') {
                    res = left * right;
                } else {
                    if (right === 0) {
                        throw new Error("Divide by Zero");
                    }
                    res = left / right;
                }
                
                tokens.splice(i - 1, 3, res);
                i--; // Step back to evaluate from updated token index
            }
        }
        
        // Pass 2: Addition and Subtraction
        let result = tokens[0];
        if (typeof result !== 'number') {
            throw new Error("Syntax Error");
        }
        
        for (let i = 1; i < tokens.length; i += 2) {
            const op = tokens[i];
            const right = tokens[i + 1];
            
            if (right === undefined || typeof right !== 'number') {
                throw new Error("Syntax Error");
            }
            
            if (op === '+') {
                result += right;
            } else if (op === '-') {
                result -= right;
            } else {
                throw new Error("Syntax Error");
            }
        }
        
        return result;
    }

    // Helper to toggle sign of the last number in the expression
    function toggleSign(str) {
        // Match numbers ending the string (including optional visual/ASCII minus signs)
        const match = str.match(/[−-]?\d*\.?\d+$/);
        if (!match) {
            const lastChar = str.trim().slice(-1);
            if (str === '' || ['+', '−', '×', '÷'].includes(lastChar)) {
                return str + '−';
            }
            return str;
        }
        const lastNum = match[0];
        const index = match.index;
        const prefix = str.slice(0, index);
        
        let toggledNum;
        if (lastNum.startsWith('−') || lastNum.startsWith('-')) {
            toggledNum = lastNum.slice(1);
        } else {
            toggledNum = '−' + lastNum;
        }
        return prefix + toggledNum;
    }

    // ==========================================================================
    // UI Display Logic
    // ==========================================================================
    function showToast(message) {
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.textContent = message;
        toastContainer.appendChild(toast);
        
        // Play click sound as alert feedback
        if (soundEnabled && audioCtx) {
            try {
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(220, audioCtx.currentTime);
                osc.frequency.setValueAtTime(150, audioCtx.currentTime + 0.1);
                gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
                osc.start();
                osc.stop(audioCtx.currentTime + 0.15);
            } catch (e) {}
        }
        
        setTimeout(() => {
            toast.remove();
        }, 3000);
    }

    function adjustFontSize() {
        const len = inputElement.textContent.length;
        if (len < 10) {
            inputElement.style.fontSize = '2.75rem';
        } else if (len < 14) {
            inputElement.style.fontSize = '2.2rem';
        } else if (len < 18) {
            inputElement.style.fontSize = '1.75rem';
        } else {
            inputElement.style.fontSize = '1.3rem';
        }
    }

    function updateDisplay() {
        // Main input shows mainExpression or "0" if empty
        const displayText = mainExpression === '' ? '0' : mainExpression;
        inputElement.textContent = displayText;
        
        adjustFontSize();
        
        // Auto scroll to display-input end so cursor is always tracked
        inputElement.scrollLeft = inputElement.scrollWidth;
        historyRow.scrollLeft = historyRow.scrollWidth;
        
        updatePreview();
    }

    function updatePreview() {
        const expr = mainExpression.trim();
        // Look for at least one operator symbol (+, −, ×, ÷) to show live result
        const hasOperator = /[+−×÷]/.test(expr);
        
        if (!hasOperator) {
            previewElement.textContent = '';
            previewRow.classList.remove('show');
            return;
        }
        
        try {
            const res = evaluateExpression(expr);
            previewElement.textContent = '= ' + formatResult(res);
            previewRow.classList.add('show');
        } catch (e) {
            // Expression is currently in progress / incomplete or errored
            previewElement.textContent = '';
            previewRow.classList.remove('show');
        }
    }

    // ==========================================================================
    // Interaction Handlers
    // ==========================================================================
    function handleInput(keyVal) {
        playClickSound();

        // 1. Digit/Decimal insertion
        if ((keyVal >= '0' && keyVal <= '9') || keyVal === '.') {
            if (justCalculated) {
                mainExpression = '';
                historyRow.textContent = '';
                justCalculated = false;
            }
            
            // Avoid duplicate decimals in the active entering number block
            if (keyVal === '.') {
                const parts = mainExpression.split(/[+−×÷]/);
                const lastPart = parts[parts.length - 1];
                if (lastPart.includes('.')) {
                    return; // Ignore key if decimal already in progress
                }
                
                // If it's a floating dot at the start of expression or operator
                if (mainExpression === '' || /[+−×÷\s]$/.test(mainExpression)) {
                    mainExpression += '0';
                }
            }
            
            // Prevent multiple zeroes at start
            if (keyVal === '0') {
                const parts = mainExpression.split(/[+−×÷]/);
                const lastPart = parts[parts.length - 1];
                if (lastPart === '0') {
                    return;
                }
            }
            
            mainExpression += keyVal;
        }
        
        // 2. Operators insertion
        else if (['+', '-', '*', '/'].includes(keyVal)) {
            justCalculated = false;
            
            // Translate computer key operators to visual layout ones
            let visualOp = '';
            if (keyVal === '+') visualOp = ' + ';
            if (keyVal === '-') visualOp = ' − ';
            if (keyVal === '*') visualOp = ' × ';
            if (keyVal === '/') visualOp = ' ÷ ';

            // If empty, allow negative visual operators or set to zero start
            if (mainExpression === '') {
                if (keyVal === '-') {
                    mainExpression = '−';
                } else {
                    mainExpression = '0' + visualOp;
                }
            } else {
                // If expression ends in an operator, replace it
                const trimmed = mainExpression.trim();
                const lastChar = trimmed.slice(-1);
                if (['+', '−', '×', '÷'].includes(lastChar)) {
                    // Find the last visual op index
                    const matchIndex = mainExpression.search(/\s[+−×÷]\s$/);
                    if (matchIndex !== -1) {
                        mainExpression = mainExpression.substring(0, matchIndex) + visualOp;
                    } else if (mainExpression.endsWith('−') || mainExpression.endsWith('-')) {
                        // replace simple negative sign
                        mainExpression = mainExpression.slice(0, -1) + visualOp;
                    }
                } else {
                    mainExpression += visualOp;
                }
            }
        }
        
        // 3. Calculation Execution
        else if (keyVal === '=') {
            if (mainExpression === '') return;
            
            try {
                const rawResult = evaluateExpression(mainExpression);
                const formattedResult = formatResult(rawResult);
                
                if (formattedResult === 'Error' || formattedResult === 'Cannot divide by zero') {
                    showToast(formattedResult);
                    return;
                }
                
                // Track calculation details
                const equation = mainExpression;
                
                // Render top display line (e.g. 12 + 5 =)
                historyRow.textContent = equation + ' =';
                
                // Save item to history list
                addHistoryItem(equation, formattedResult);
                
                // Put calculated output as current expression
                mainExpression = formattedResult;
                justCalculated = true;
                
            } catch (e) {
                showToast(e.message || "Invalid expression");
            }
        }
        
        // 4. Backspace Single Delete
        else if (keyVal === 'backspace') {
            if (justCalculated) {
                mainExpression = '';
                historyRow.textContent = '';
                justCalculated = false;
            } else {
                // If ending with padded operator spaces, remove them entirely
                if (mainExpression.endsWith(' ')) {
                    mainExpression = mainExpression.slice(0, -3);
                } else {
                    mainExpression = mainExpression.slice(0, -1);
                }
            }
        }
        
        // 5. All Clear
        else if (keyVal === 'clear') {
            mainExpression = '';
            historyRow.textContent = '';
            justCalculated = false;
        }
        
        // 6. Clear Entry (CE) - deletes only the last number unit
        else if (keyVal === 'clear-entry') {
            if (justCalculated) {
                mainExpression = '';
                historyRow.textContent = '';
                justCalculated = false;
            } else {
                // Split by spaces to separate visual operators and numbers
                const tokens = mainExpression.trim().split(' ');
                if (tokens.length > 0) {
                    const lastToken = tokens[tokens.length - 1];
                    // If it's a number, drop it
                    if (!['+', '−', '×', '÷'].includes(lastToken)) {
                        tokens.pop();
                        mainExpression = tokens.join(' ');
                        if (tokens.length > 0) {
                            mainExpression += ' '; // Add space trailing back operator
                        }
                    } else {
                        // If it's an operator, drop it too
                        tokens.pop();
                        mainExpression = tokens.join(' ');
                        // Keep space suffix if operator remains
                        if (tokens.length > 0 && ['+', '−', '×', '÷'].includes(tokens[tokens.length-1])) {
                            mainExpression += ' ';
                        }
                    }
                }
            }
        }
        
        // 7. Negate sign toggle
        else if (keyVal === 'toggle-sign') {
            if (justCalculated) {
                mainExpression = formatResult(-parseFloat(mainExpression));
                justCalculated = false;
            } else {
                mainExpression = toggleSign(mainExpression);
            }
        }

        updateDisplay();
    }

    // Key Pad Event Delegation
    keysPad.addEventListener('click', (e) => {
        const keyBtn = e.target.closest('.key');
        if (!keyBtn) return;
        
        const action = keyBtn.getAttribute('data-key');
        handleInput(action);
    });

    // ==========================================================================
    // History Persistence & UI Drawer
    // ==========================================================================
    function addHistoryItem(expr, res) {
        // Prevent storing duplicates sequentially
        if (calculationHistory.length > 0 && 
            calculationHistory[0].expression === expr && 
            calculationHistory[0].result === res) {
            return;
        }
        
        calculationHistory.unshift({ expression: expr, result: res });
        
        // Limit history to 30 items
        if (calculationHistory.length > 30) {
            calculationHistory.pop();
        }
        
        localStorage.setItem('aerocalc_history', JSON.stringify(calculationHistory));
        renderHistory();
    }

    function renderHistory() {
        historyList.innerHTML = '';
        
        if (calculationHistory.length === 0) {
            historyList.innerHTML = '<div class="no-history">No history yet</div>';
            return;
        }
        
        calculationHistory.forEach((item, index) => {
            const itemDiv = document.createElement('div');
            itemDiv.className = 'history-item';
            itemDiv.innerHTML = `
                <div class="history-expr">${item.expression} =</div>
                <div class="history-res">${item.result}</div>
            `;
            
            itemDiv.addEventListener('click', () => {
                // Load clicked items into expression inputs
                mainExpression = item.result;
                historyRow.textContent = item.expression + ' =';
                justCalculated = true;
                updateDisplay();
                closeHistoryDrawer();
                playClickSound();
            });
            
            historyList.appendChild(itemDiv);
        });
    }

    function openHistoryDrawer() {
        historyDrawer.classList.add('open');
        playClickSound();
    }

    function closeHistoryDrawer() {
        historyDrawer.classList.remove('open');
        playClickSound();
    }

    historyToggle.addEventListener('click', openHistoryDrawer);
    historyClose.addEventListener('click', closeHistoryDrawer);
    
    clearHistoryBtn.addEventListener('click', () => {
        calculationHistory = [];
        localStorage.removeItem('aerocalc_history');
        renderHistory();
        playClickSound();
        showToast("History cleared");
    });

    // Close history drawer when clicking outside the calculator container
    document.addEventListener('click', (e) => {
        if (!historyDrawer.contains(e.target) && !historyToggle.contains(e.target) && historyDrawer.classList.contains('open')) {
            closeHistoryDrawer();
        }
    });

    // ==========================================================================
    // Keyboard Event Handlers & Sync styling
    // ==========================================================================
    const keyboardMap = {
        '0': '0', '1': '1', '2': '2', '3': '3', '4': '4',
        '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
        '.': '.', ',': '.',
        '+': '+', '-': '-', '*': '*', '/': '/',
        'Enter': '=', '=': '=',
        'Backspace': 'backspace', 'Delete': 'clear-entry',
        'Escape': 'clear', 'c': 'clear', 'C': 'clear'
    };

    // Maps keyboard inputs to DOM button elements to apply click highlight sync
    const keyToDomIdMap = {
        '0': 'key-0', '1': 'key-1', '2': 'key-2', '3': 'key-3', '4': 'key-4',
        '5': 'key-5', '6': 'key-6', '7': 'key-7', '8': 'key-8', '9': 'key-9',
        '.': 'key-decimal', '+': 'key-add', '-': 'key-subtract', '*': 'key-multiply',
        '/': 'key-divide', '=': 'key-equals', 'Enter': 'key-equals',
        'Backspace': 'key-backspace', 'Escape': 'key-ac', 'Delete': 'key-ce'
    };

    document.addEventListener('keydown', (e) => {
        // Prevent default actions for standard calculator browser keys (like backspace/slash)
        // to avoid scrolling issues or opening search tabs
        if (keyboardMap[e.key] !== undefined) {
            e.preventDefault();
            
            const action = keyboardMap[e.key];
            handleInput(action);
            
            // Keyboard visual feedback
            const targetId = keyToDomIdMap[e.key];
            if (targetId) {
                const btn = document.getElementById(targetId);
                if (btn) {
                    btn.classList.add('kbd-active');
                    setTimeout(() => {
                        btn.classList.remove('kbd-active');
                    }, 100);
                }
            }
        }
    });
});
