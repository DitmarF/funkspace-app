import { createGame } from "../dist/index.js";

const canvas = document.querySelector("#game-canvas");
const viewport = document.querySelector("#game-viewport");
const inputScope = document.querySelector("#game-input-scope");
const actions = document.querySelector("#game-actions");
const weaponControls = document.querySelector("#game-weapon-controls");
const ammo = document.querySelector("#game-ammo");
const ammoCount = document.querySelector("#game-ammo-count");
const reloadState = document.querySelector("#game-reload-state");
const dashButton = document.querySelector("#game-dash");
const dashState = document.querySelector("#game-dash-state");
const wave = document.querySelector("#game-wave");
const health = document.querySelector("#game-health");
const kills = document.querySelector("#game-kills");
const announcement = document.querySelector("#game-announcement");
const restartButton = document.querySelector("#game-restart");
const upgradePanel = document.querySelector("#game-upgrades");
const upgradeOptions = document.querySelector("#game-upgrade-options");
const introPanel = document.querySelector("#game-intro");
const startButton = document.querySelector("#game-start");
const resultPanel = document.querySelector("#game-result");
const resultOutcome = document.querySelector("#game-result-outcome");
const resultScore = document.querySelector("#game-result-score");
const resultWave = document.querySelector("#game-result-wave");
const resultTime = document.querySelector("#game-result-time");
const replayButton = document.querySelector("#game-replay");

if (
  !(canvas instanceof HTMLCanvasElement) ||
  !(viewport instanceof HTMLElement) ||
  !(inputScope instanceof HTMLElement) ||
  !(actions instanceof HTMLElement) ||
  !(weaponControls instanceof HTMLElement) ||
  !(ammo instanceof HTMLElement) ||
  !(ammoCount instanceof HTMLElement) ||
  !(reloadState instanceof HTMLElement) ||
  !(dashButton instanceof HTMLButtonElement) ||
  !(dashState instanceof HTMLElement) ||
  !(wave instanceof HTMLElement) ||
  !(health instanceof HTMLElement) ||
  !(kills instanceof HTMLElement) ||
  !(announcement instanceof HTMLElement) ||
  !(restartButton instanceof HTMLButtonElement) ||
  !(upgradePanel instanceof HTMLElement) ||
  !(upgradeOptions instanceof HTMLElement) ||
  !(introPanel instanceof HTMLElement) ||
  !(startButton instanceof HTMLButtonElement) ||
  !(resultPanel instanceof HTMLElement) ||
  !(resultOutcome instanceof HTMLElement) ||
  !(resultScore instanceof HTMLElement) ||
  !(resultWave instanceof HTMLElement) ||
  !(resultTime instanceof HTMLElement) ||
  !(replayButton instanceof HTMLButtonElement)
) {
  throw new Error("The Wave Survivor demo markup is incomplete.");
}

const canvasStyle = getComputedStyle(canvas);
const foreground = canvasStyle.color;
let previousPhase = null;
let selectionInProgress = false;
let selectedUpgradeTitle = null;
let restartInProgress = false;
let focusOnVisibilityReturn = false;
const optionTitlesById = new Map();
const weaponButtons = actions.querySelectorAll("button[data-weapon]");
const weaponShortcuts = new Map([
  ["1", "knife"],
  ["2", "gun"],
  ["3", "shotgun"],
]);
const actionListeners = new AbortController();
const actionListenerOptions = { signal: actionListeners.signal };
const actionContacts = new Map();
const suppressedPointerClicks = new WeakSet();
let nativeMouseButton = null;
let nativeSpaceButton = null;

const setText = (element, text) => {
  if (element.textContent !== text) element.textContent = text;
};

const setAriaFlag = (element, attribute, flag) => {
  const value = String(flag);
  if (element.getAttribute(attribute) !== value) {
    element.setAttribute(attribute, value);
  }
};

const clearActionInput = () => {
  if (nativeMouseButton) suppressedPointerClicks.add(nativeMouseButton);
  nativeMouseButton = null;
  nativeSpaceButton = null;
  const contacts = [...actionContacts];
  actionContacts.clear();
  for (const [pointerId, button] of contacts) {
    if (!button.hasPointerCapture(pointerId)) continue;
    try {
      button.releasePointerCapture(pointerId);
    } catch {
      // The browser may already have released capture during interruption.
    }
  }
};

const renderActionStatus = (status) => {
  const showActions = status.phase === "playing" || status.phase === "paused";
  actions.inert = !showActions;
  const canAct = status.phase === "playing";
  for (const button of weaponButtons) {
    setAriaFlag(
      button,
      "aria-pressed",
      button.dataset.weapon === status.selectedWeapon,
    );
    setAriaFlag(button, "aria-disabled", !canAct);
  }
  setAriaFlag(dashButton, "aria-disabled", !canAct || !status.dashReady);
  setText(dashState, status.dashReady ? "Ready" : "Recharging");

  const firearm =
    status.selectedWeapon === "gun"
      ? status.gunAmmo
      : status.selectedWeapon === "shotgun"
        ? status.shotgunAmmo
        : null;
  ammo.hidden = !firearm;
  if (firearm) {
    setText(ammoCount, `${firearm.rounds} / ${firearm.capacity}`);
    reloadState.hidden = !firearm.isReloading;
  }
};

const clearUpgradeOptions = () => {
  optionTitlesById.clear();
  upgradeOptions.replaceChildren();
};

const hideAndClearUpgradePanel = () => {
  upgradePanel.hidden = true;
  clearUpgradeOptions();
};

const setUpgradeButtonsDisabled = (disabled) => {
  for (const button of upgradeOptions.querySelectorAll("button")) {
    button.disabled = disabled;
  }
};

const renderUpgradeOptions = (options) => {
  clearUpgradeOptions();

  for (const option of options) {
    const button = document.createElement("button");
    const title = document.createElement("span");
    const description = document.createElement("span");

    button.type = "button";
    button.className = "upgrade-option";
    button.dataset.upgradeId = option.id;
    title.className = "upgrade-option-title";
    title.textContent = option.title;
    description.className = "upgrade-option-description";
    description.textContent = option.description;

    button.append(title, description);
    upgradeOptions.append(button);
    optionTitlesById.set(option.id, option.title);
  }

  upgradePanel.hidden = false;
  upgradePanel.scrollTop = 0;
  upgradeOptions.querySelector("button")?.focus({ preventScroll: true });
};

const clearResult = () => {
  resultPanel.hidden = true;
  resultOutcome.textContent = "";
  resultScore.textContent = "";
  resultWave.textContent = "";
  resultTime.textContent = "";
};

const showResult = (result) => {
  hideAndClearUpgradePanel();
  introPanel.hidden = true;
  restartButton.hidden = true;
  selectedUpgradeTitle = null;
  selectionInProgress = false;
  const outcome = result.outcome === "won" ? "You won!" : "You lost";
  // Format only the supplied duration; the UI owns no clock or score calculation.
  const elapsed = `${Math.floor(result.elapsedSeconds / 60)}:${String(Math.floor(result.elapsedSeconds % 60)).padStart(2, "0")}`;
  resultOutcome.textContent = outcome;
  resultScore.textContent = String(result.score);
  resultWave.textContent = String(result.waveReached);
  resultTime.textContent = elapsed;
  resultPanel.hidden = false;
  resultPanel.scrollTop = 0;
  canvas.tabIndex = -1;
  announcement.textContent = `${outcome} Score ${result.score}. Wave reached ${result.waveReached}. Elapsed time ${elapsed}. Replay is available.`;
  resultOutcome.focus({ preventScroll: true });
};

const game = createGame({
  canvas,
  viewport,
  keyboardScope: inputScope,
  controlOverlay: [weaponControls, dashButton],
  onStatusChange: (status) => {
    setText(wave, `Wave: ${status.waveNumber}`);
    setText(
      health,
      `Health: ${status.currentHealth} / ${status.maximumHealth}`,
    );
    setText(kills, `Kills: ${status.killCount}`);
    if (status.phase !== "playing" && status.phase !== previousPhase) {
      clearActionInput();
    }
    renderActionStatus(status);
    restartButton.hidden = status.phase !== "wave-cleared";
    canvas.dataset.gameState = status.phase;
    canvas.tabIndex = status.phase === "playing" ? 0 : -1;
    if (
      status.phase !== "choosing-upgrade" &&
      !selectionInProgress &&
      !upgradePanel.hidden
    ) {
      hideAndClearUpgradePanel();
    }
    if (status.phase === "wave-cleared" && previousPhase !== "wave-cleared") {
      announcement.textContent = `Wave ${status.waveNumber} cleared. All upgrades maxed — restart to play again.`;
      restartButton.focus();
    }

    previousPhase = status.phase;
  },
  onEvent: (event) => {
    switch (event.type) {
      case "wave-started":
        if (event.encounterKind === "boss") {
          announcement.textContent =
            "Boss incoming. Move clear of the entry lane.";
        } else if (selectedUpgradeTitle) {
          announcement.textContent = `${selectedUpgradeTitle} selected. Wave ${event.waveNumber} started.`;
        } else if (restartInProgress) {
          announcement.textContent = `New run started. Wave ${event.waveNumber}.`;
        } else {
          announcement.textContent = `Wave ${event.waveNumber} started.`;
        }
        return;
      case "wave-cleared":
        announcement.textContent = `Wave ${event.waveNumber} cleared.`;
        return;
      case "upgrade-choice-requested":
        renderUpgradeOptions(event.options);
        announcement.textContent = `Wave ${event.clearedWaveNumber} cleared. Upgrade choice available.`;
        return;
      case "run-finished":
        showResult(event.result);
        return;
    }
  },
  theme: {
    colors: {
      background: canvasStyle.backgroundColor,
      player: foreground,
      enemy: foreground,
      projectile: foreground,
      effect: foreground,
    },
  },
});

const getActionButton = (target) => {
  if (!(target instanceof Element)) return null;
  const button = target.closest("button");
  return button instanceof HTMLButtonElement && actions.contains(button)
    ? button
    : null;
};

const canUseAction = (button) =>
  previousPhase === "playing" &&
  !document.hidden &&
  button.getAttribute("aria-disabled") !== "true";

const activateAction = (button) => {
  if (!canUseAction(button)) return;
  if (button === dashButton) game.requestDash();
  else game.selectWeapon(button.dataset.weapon);
};

const handleActionPointerDown = (event) => {
  const button = getActionButton(event.target);
  if (!button || event.button !== 0) return;
  if (event.pointerType === "mouse") {
    nativeMouseButton = button;
    if (canUseAction(button)) suppressedPointerClicks.delete(button);
    else suppressedPointerClicks.add(button);
    return;
  }
  if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
  // An additional contact may receive pointer events without a native click.
  suppressedPointerClicks.add(button);
  if (!canUseAction(button)) return;

  try {
    button.setPointerCapture(event.pointerId);
  } catch {
    return;
  }
  actionContacts.set(event.pointerId, button);
};

const handleActionPointerUp = (event) => {
  const button = actionContacts.get(event.pointerId);
  if (!button) return;
  actionContacts.delete(event.pointerId);
  const hit = document.elementFromPoint(event.clientX, event.clientY);
  if (button.contains(hit)) activateAction(button);
};

const cancelActionContact = (event) => {
  actionContacts.delete(event.pointerId);
};

const handleActionClick = (event) => {
  const button = getActionButton(event.target);
  if (!button) return;
  if (nativeMouseButton === button) nativeMouseButton = null;
  if (
    event.detail > 0 &&
    (event.pointerType === "touch" ||
      event.pointerType === "pen" ||
      event.sourceCapabilities?.firesTouchEvents ||
      suppressedPointerClicks.has(button))
  ) {
    return;
  }
  activateAction(button);
};

const isSpace = (event) => event.code === "Space" || event.key === " ";

const handleActionKeyDown = (event) => {
  const button = getActionButton(event.target);
  const space = isSpace(event);
  if (button && (space || event.key === "Enter")) {
    if (event.repeat || !canUseAction(button)) {
      event.preventDefault();
    } else if (space) {
      nativeSpaceButton = button;
    }
    return;
  }
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    previousPhase !== "playing" ||
    document.hidden
  ) {
    return;
  }

  if (event.target === canvas && space) {
    event.preventDefault();
    if (!event.repeat) game.requestDash();
  } else {
    const weapon = weaponShortcuts.get(event.key);
    if (!weapon) return;
    event.preventDefault();
    if (!event.repeat) game.selectWeapon(weapon);
  }
};

const handleActionKeyUp = (event) => {
  if (!isSpace(event)) return;
  const button = getActionButton(event.target);
  if (button && (nativeSpaceButton !== button || !canUseAction(button))) {
    event.preventDefault();
  }
  nativeSpaceButton = null;
};

const handleActionFocusOut = (event) => {
  nativeSpaceButton = null;
  if (
    !(event.relatedTarget instanceof Node) ||
    !inputScope.contains(event.relatedTarget)
  ) {
    clearActionInput();
  }
};

const handleStart = () => {
  clearActionInput();
  introPanel.hidden = true;
  startButton.disabled = true;
  game.start();
  focusOnVisibilityReturn = document.hidden;
  if (document.hidden) game.pause();
  else canvas.focus({ preventScroll: true });
};

const handleRestart = () => {
  clearActionInput();
  restartInProgress = true;
  hideAndClearUpgradePanel();
  clearResult();
  introPanel.hidden = true;
  selectedUpgradeTitle = null;
  selectionInProgress = false;
  game.restart();
  restartInProgress = false;
  focusOnVisibilityReturn = document.hidden;
  if (document.hidden) game.pause();
  else canvas.focus({ preventScroll: true });
};

const handleUpgradeSelection = (event) => {
  if (selectionInProgress || !(event.target instanceof Element)) return;

  const button = event.target.closest("button[data-upgrade-id]");
  if (
    !(button instanceof HTMLButtonElement) ||
    !upgradeOptions.contains(button)
  )
    return;

  const upgradeId = button.dataset.upgradeId;
  if (!upgradeId) return;

  selectionInProgress = true;
  selectedUpgradeTitle = optionTitlesById.get(upgradeId) ?? "Upgrade";
  setUpgradeButtonsDisabled(true);

  const accepted = game.chooseUpgrade(upgradeId);
  if (accepted) {
    hideAndClearUpgradePanel();
    canvas.focus({ preventScroll: true });
  } else {
    selectionInProgress = false;
    selectedUpgradeTitle = null;
    setUpgradeButtonsDisabled(false);
    button.focus({ preventScroll: true });
    announcement.textContent = "That upgrade is unavailable. Choose another.";
    return;
  }

  selectionInProgress = false;
  selectedUpgradeTitle = null;
};

const handleVisibilityChange = () => {
  if (document.hidden) {
    clearActionInput();
    game.pause();
  } else {
    game.resume();
    if (focusOnVisibilityReturn && previousPhase === "playing") {
      canvas.focus({ preventScroll: true });
    }
    focusOnVisibilityReturn = false;
  }
};

const destroyGame = () => {
  actionListeners.abort();
  clearActionInput();
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  restartButton.removeEventListener("click", handleRestart);
  startButton.removeEventListener("click", handleStart);
  replayButton.removeEventListener("click", handleRestart);
  upgradeOptions.removeEventListener("click", handleUpgradeSelection);
  window.removeEventListener("pagehide", destroyGame);
  selectionInProgress = false;
  selectedUpgradeTitle = null;
  restartInProgress = false;
  focusOnVisibilityReturn = false;
  hideAndClearUpgradePanel();
  clearResult();
  game.destroy();
};

document.addEventListener("visibilitychange", handleVisibilityChange);
actions.addEventListener(
  "pointerdown",
  handleActionPointerDown,
  actionListenerOptions,
);
actions.addEventListener(
  "pointerup",
  handleActionPointerUp,
  actionListenerOptions,
);
actions.addEventListener(
  "pointercancel",
  cancelActionContact,
  actionListenerOptions,
);
actions.addEventListener(
  "lostpointercapture",
  cancelActionContact,
  actionListenerOptions,
);
actions.addEventListener("click", handleActionClick, actionListenerOptions);
inputScope.addEventListener(
  "keydown",
  handleActionKeyDown,
  actionListenerOptions,
);
inputScope.addEventListener("keyup", handleActionKeyUp, actionListenerOptions);
inputScope.addEventListener(
  "focusout",
  handleActionFocusOut,
  actionListenerOptions,
);
window.addEventListener("blur", clearActionInput, actionListenerOptions);
restartButton.addEventListener("click", handleRestart);
startButton.addEventListener("click", handleStart);
replayButton.addEventListener("click", handleRestart);
upgradeOptions.addEventListener("click", handleUpgradeSelection);
window.addEventListener("pagehide", destroyGame, { once: true });
