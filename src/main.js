import { loadNamesFromRoot } from './namesLoader.js';
import { SoundEngine } from './soundEngine.js';
import { DrawScene } from './DrawScene.js';

const STORAGE_KEY_WINNERS = 'sorteio3d_winners_v1';

const canvasContainer = document.getElementById('canvas-container');
const statusSubtitle = document.getElementById('status-subtitle');
const emptyAlert = document.getElementById('empty-alert');
const emptyMessage = document.getElementById('empty-message');

const btnSound = document.getElementById('btn-sound');
const soundIcon = document.getElementById('sound-icon');
const btnReload = document.getElementById('btn-reload');
const btnPoolModal = document.getElementById('btn-pool-modal');
const btnClosePool = document.getElementById('btn-close-pool');
const poolDrawer = document.getElementById('pool-drawer');

const winnersSidebar = document.getElementById('winners-sidebar');
const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
const sidebarBody = document.getElementById('sidebar-body');
const winnersCount = document.getElementById('winners-count');
const winnersList = document.getElementById('winners-list');
const noWinnersHint = document.getElementById('no-winners-hint');
const btnResetWinners = document.getElementById('btn-reset-winners');

const poolCount = document.getElementById('pool-count');
const poolList = document.getElementById('pool-list');

const controlsIdle = document.getElementById('controls-idle');
const controlsDrawing = document.getElementById('controls-drawing');
const controlsWinner = document.getElementById('controls-winner');

const chkRemoveWinner = document.getElementById('chk-remove-winner');
const btnStart = document.getElementById('btn-start');
const btnBackOrbit = document.getElementById('btn-back-orbit');
const btnDrawAgain = document.getElementById('btn-draw-again');

const drawingPhaseLabel = document.getElementById('drawing-phase-label');
const countdownText = document.getElementById('countdown-text');
const progressFill = document.getElementById('progress-fill');
const winnerNameDisplay = document.getElementById('winner-name-display');

const soundEngine = new SoundEngine();

let allNames = [];
let activePool = [];
let drawnWinners = loadStoredWinners();
let lastWinnerIndex = -1;
let soundEnabled = true;

function loadStoredWinners() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_WINNERS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) => item && typeof item.name === 'string' && typeof item.time === 'string'
    );
  } catch {
    return [];
  }
}

function saveStoredWinners() {
  try {
    localStorage.setItem(STORAGE_KEY_WINNERS, JSON.stringify(drawnWinners));
  } catch {
    // Ignora erro caso armazenamento esteja indisponível
  }
}

function formatCurrentTime() {
  const now = new Date();
  return now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function setViewState(state) {
  controlsIdle.classList.toggle('hidden', state !== 'idle');
  controlsDrawing.classList.toggle('hidden', state !== 'drawing');
  controlsWinner.classList.toggle('hidden', state !== 'winner');

  const isDrawing = state === 'drawing';
  btnReload.disabled = isDrawing;
  btnResetWinners.disabled = isDrawing || drawnWinners.length === 0;
}

function renderWinnersSidebar() {
  winnersCount.textContent = String(drawnWinners.length);
  winnersList.innerHTML = '';
  noWinnersHint.classList.toggle('hidden', drawnWinners.length > 0);
  btnResetWinners.disabled = drawScene.mode === 'drawing' || drawnWinners.length === 0;

  drawnWinners.forEach((entry, idx) => {
    const li = document.createElement('li');
    li.className = 'winner-history-item';
    if (idx === drawnWinners.length - 1) {
      li.classList.add('is-latest');
    }

    const left = document.createElement('div');
    left.className = 'winner-history-left';

    const order = document.createElement('span');
    order.className = 'winner-order';
    order.textContent = `#${String(idx + 1).padStart(2, '0')}`;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'winner-history-name';
    nameSpan.textContent = entry.name;
    nameSpan.title = entry.name;

    left.append(order, nameSpan);

    const timeSpan = document.createElement('span');
    timeSpan.className = 'winner-time';
    timeSpan.textContent = entry.time;

    li.append(left, timeSpan);
    winnersList.appendChild(li);
  });

  sidebarBody.scrollTop = sidebarBody.scrollHeight;
}

function renderPoolList() {
  poolCount.textContent = String(activePool.length);
  poolList.innerHTML = '';

  activePool.forEach((name, idx) => {
    const li = document.createElement('li');
    const nameSpan = document.createElement('span');
    nameSpan.textContent = name;
    const idxSpan = document.createElement('span');
    idxSpan.className = 'idx';
    idxSpan.textContent = `#${String(idx + 1).padStart(2, '0')}`;
    li.append(nameSpan, idxSpan);
    poolList.appendChild(li);
  });
}

function updateSubtitle() {
  if (activePool.length === 0) {
    statusSubtitle.innerHTML = 'Nenhum participante ativo de <code>nomes.txt</code>';
    return;
  }
  const label = activePool.length === 1 ? 'participante' : 'participantes';
  statusSubtitle.innerHTML = `<code>nomes.txt</code> • ${activePool.length} ${label} na urna`;
}

function syncEmptyState(errorText = '') {
  const isEmpty = activePool.length === 0;
  emptyAlert.classList.toggle('hidden', !isEmpty);
  btnStart.disabled = isEmpty;

  if (errorText) {
    emptyMessage.textContent = errorText;
  } else if (allNames.length > 0 && activePool.length === 0) {
    emptyMessage.textContent =
      'Todos os nomes já foram sorteados. Clique em "Resetar listagem" no painel lateral ou recarregue nomes.txt.';
  } else {
    emptyMessage.innerHTML =
      'Adicione ao menos um nome por linha no arquivo <code>nomes.txt</code> na raiz do projeto e clique em <strong>Recarregar</strong>.';
  }
}

function applyPoolToScene() {
  drawScene.setNames(activePool);
  updateSubtitle();
  renderPoolList();
  renderWinnersSidebar();
  syncEmptyState();
  setViewState('idle');
}

function consumeLastWinnerIfNeeded() {
  if (chkRemoveWinner.checked && lastWinnerIndex >= 0 && lastWinnerIndex < activePool.length) {
    activePool.splice(lastWinnerIndex, 1);
    lastWinnerIndex = -1;
    drawScene.setNames(activePool);
    updateSubtitle();
    renderPoolList();
    syncEmptyState();
    return true;
  }
  lastWinnerIndex = -1;
  return false;
}

function getPhaseLabel(progress) {
  if (progress < 0.28) return 'Acelerando vórtice 3D...';
  if (progress < 0.72) return 'Varredura aleatória em alta velocidade...';
  if (progress < 0.95) return 'Desacelerando e convergindo...';
  return 'Revelando nome sorteado!';
}

const drawScene = new DrawScene(canvasContainer, {
  soundEngine,
  onTick(progress, remainingSeconds) {
    countdownText.textContent = `${remainingSeconds.toFixed(1)}s`;
    progressFill.style.width = `${(progress * 100).toFixed(1)}%`;
    drawingPhaseLabel.textContent = getPhaseLabel(progress);
  },
  onComplete(winnerName, winnerIndex) {
    lastWinnerIndex = winnerIndex;
    drawnWinners.push({ name: winnerName, time: formatCurrentTime() });
    saveStoredWinners();
    winnerNameDisplay.textContent = winnerName;
    renderWinnersSidebar();
    setViewState('winner');
  },
});

async function refreshNamesFromDisk() {
  try {
    const loaded = await loadNamesFromRoot();
    allNames = loaded;
    activePool = [...loaded];
    lastWinnerIndex = -1;
    applyPoolToScene();
  } catch (err) {
    allNames = [];
    activePool = [];
    drawScene.setNames([]);
    updateSubtitle();
    renderPoolList();
    renderWinnersSidebar();
    syncEmptyState(err instanceof Error ? err.message : 'Erro ao carregar nomes.txt.');
    setViewState('idle');
  }
}

function triggerDraw() {
  if (drawScene.mode === 'drawing') return;

  if (drawScene.mode === 'winner') {
    consumeLastWinnerIfNeeded();
  }

  if (activePool.length === 0) {
    setViewState('idle');
    return;
  }

  poolDrawer.classList.add('hidden');
  progressFill.style.width = '0%';
  countdownText.textContent = '10.0s';
  drawingPhaseLabel.textContent = 'Iniciando vórtice 3D...';

  if (drawScene.startDraw()) {
    setViewState('drawing');
  }
}

// Eventos de UI
btnStart.addEventListener('click', triggerDraw);
btnDrawAgain.addEventListener('click', triggerDraw);

btnBackOrbit.addEventListener('click', () => {
  const removed = consumeLastWinnerIfNeeded();
  if (!removed) {
    drawScene.resetToIdle();
  }
  setViewState('idle');
});

btnReload.addEventListener('click', () => {
  if (drawScene.mode === 'drawing') return;
  refreshNamesFromDisk();
});

btnSound.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  soundEngine.setEnabled(soundEnabled);
  soundIcon.textContent = soundEnabled ? '🔊' : '🔇';
});

btnPoolModal.addEventListener('click', () => {
  poolDrawer.classList.toggle('hidden');
});

btnClosePool.addEventListener('click', () => {
  poolDrawer.classList.add('hidden');
});

btnToggleSidebar.addEventListener('click', () => {
  winnersSidebar.classList.toggle('collapsed');
});

// Única ação que limpa a listagem de nomes sorteados
btnResetWinners.addEventListener('click', () => {
  if (drawScene.mode === 'drawing') return;
  drawnWinners = [];
  saveStoredWinners();
  lastWinnerIndex = -1;
  if (activePool.length !== allNames.length) {
    activePool = [...allNames];
    applyPoolToScene();
  } else {
    renderWinnersSidebar();
    if (drawScene.mode === 'winner') {
      drawScene.resetToIdle();
      setViewState('idle');
    } else {
      btnResetWinners.disabled = true;
    }
  }
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Space' && !event.repeat) {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
    event.preventDefault();
    triggerDraw();
  }
});

// Inicialização
renderWinnersSidebar();
refreshNamesFromDisk();
