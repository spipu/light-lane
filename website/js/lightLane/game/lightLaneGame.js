/**
 * The flow of a run (modelled on RacingGame, tech § 3.1): the files loaded, the scene shown, the frames, the
 * countdown, the pause menu over the frozen run (LightLanePauseModal: Escape, Start, the pause button of the HUD or of
 * the touch controls, a hidden page), restart and quit. The player's orders come from the controls through the
 * sampler (LightLaneCommandSampler); the simulation (LightLaneSimulation) never sees the engine; the presentation
 * (LightLanePresentation) reads it. Any error of the run stops it and brings the menus back with the error (_guard).
 *
 * The test mode (LightLaneTestMode, local host only) imposes the start tier and the scripted orders; with `pilot`, the
 * robot (LightLaneRobot) gives the orders.
 *
 * Continue: the run is kept (LightLaneRunSave) on each pause and dropped when it ends; never under the test mode.
 */
class LightLaneGame {
    /**
     * @param {LightLaneMenuNavigator} navigator
     * @param {LightLaneTestMode}      testMode
     */
    constructor(navigator, testMode) {
        this._navigator       = navigator;
        this._testMode        = testMode;
        this._simulation      = new LightLaneSimulation();
        this._presentation    = new LightLanePresentation(this._simulation);
        this._controls        = null;
        this._sampler         = null;
        this._robot           = null;
        this._orders          = [];
        this._running         = false;
        this._paused          = false;
        this._pauseWasDown    = true;
        this._pauseDisplay    = null;
        this._pauseModal      = null;
        // The pause menu was at its root on the previous frame: an Escape that has just closed the options (the
        // socle closes them on keydown) must not also leave the pause.
        this._pauseAtRoot     = false;
        this._best            = null;    // the record: {score, distance, coins}, null without any
        this._overDisplay     = null;
        this._overModal       = null;
        this._overPending     = false;   // the run is over, its score being saved
        this._passed          = 0;       // the gallery's items passed this run, as last handed to the gallery
        this._banked          = 0;       // the run's coins already paid into the wallet
        this._ended           = false;   // the run's death seen: its coins paid in, the run kept dropped
        this._animateCallback = (timestamp) => this._guard(this._animate, timestamp);
        this._onVisibility    = () => this._guard(this._visibilityChanged);
    }

    /**
     * @param {{state: object, banked: int}|null} saved - the run kept to read back (Continue), null for a new run
     */
    async start(saved = null) {
        const best = await lightLaneScores.list().then((scores) => ((scores.length > 0) ? LightLaneGame._record(scores[0]) : null), () => null);
        loader.reset();
        loader.beginBatch();
        this._presentation.build(this._testMode.isLod());
        loader.setCallback(() => {
            loader.clearCallback();
            this._guard(this._begin, {best: best, saved: saved});
        });
        loader.endBatch();
    }

    // Leaving the run (confirmed in the pause, or from the game over): the main menu; the run kept is dropped.
    quit() {
        if (!this._running) {
            return;
        }
        this._clearRun();
        this._teardown();
        this._navigator.endGame();
    }

    _begin({best, saved}) {
        this._best = best;
        this._presentation.show(best, () => this._guard(this._togglePause));
        this._controls = new LightLaneControls(this._presentation.getDisplay());
        this._sampler  = new LightLaneCommandSampler(this._controls, this._testMode.getScript());
        this._robot    = ((this._testMode.isPilot()) ? new LightLaneRobot() : null);
        this._presentation.bindControls(this._controls);
        this._running  = true;
        document.addEventListener('visibilitychange', this._onVisibility);
        // Played with a gamepad, the screen gets no touch to keep it awake.
        new ScreenWakeLock().init();
        if ((saved === null) || !this._resumeRun(saved)) {
            this._newRun();
        }
        // The test mode (local host only) reaches the run from the console and the browser checks.
        if (this._testMode.isActive()) {
            window[LightLaneGame.TEST_HANDLE] = this;
            this._presentation.setShieldSource((this._testMode.isShield()) ? () => this._simulation.getShieldDeaths() : null);
        }
        requestAnimationFrame(this._animateCallback);
    }

    // The test mode's view of the run (gameplay § 13): read only.
    getSimulation() {
        return this._simulation;
    }

    _newRun() {
        const test = this._testMode;
        this._clearRun();
        this._simulation.newRun({
            tier:   (test.getTier() ?? 0),
            seed:   (test.getSeed() ?? LightLaneRandom.freshSeed()),
            track:  test.getTrack(),
            shield: test.isShield(),
            speed:  test.getSpeed(),
            bonus:  test.getBonus()
        });
        this._overPending = false;
        this._passed      = 0;
        this._banked      = 0;
        this._ended       = false;
        this._presentation.newRun();
        this._sampler.restart();
        if (this._robot !== null) {
            this._robot.reset();
        }
        this._presentation.getEngine().resetDeltaClock();
    }

    /**
     * @param {{state: object, banked: int}} saved - the run kept (Continue), then the countdown of a resume
     * @returns {boolean} false when it cannot be read (it is dropped; a new run follows)
     */
    _resumeRun(saved) {
        if (this._testMode.isActive() || !LightLaneGame._readRun(this._simulation, saved.state)) {
            this._clearRun();
            return false;
        }
        this._overPending = false;
        this._passed      = this._simulation.getPassed();
        this._banked      = saved.banked;
        this._ended       = false;
        this._presentation.resumeRun();
        this._sampler.restart();
        this._simulation.resume();
        this._presentation.getEngine().resetDeltaClock();

        return true;
    }

    static _readRun(simulation, state) {
        try {
            return simulation.readState(state);
        } catch (error) {
            console.warn('LightLaneGame - the run kept could not be read: ' + error.message);
            return false;
        }
    }

    // The run kept for Continue, written after the coins are banked (they are not paid in twice when it is read back);
    // none before a new run's countdown is over.
    _saveRun() {
        const simulation = this._simulation;
        if (this._testMode.isActive() || ((simulation.getState() === LightLaneSimulation.COUNTDOWN) && simulation.isNewRun())) {
            return;
        }
        lightLaneRunSave.save(simulation.writeState(), this._banked);
    }

    // The death, from its first frame: the coins paid in and the run kept dropped at once (a page hidden or closed
    // while the runner falls never reaches the game over).
    _endRun() {
        const state = this._simulation.getState();
        if (this._ended || ((state !== LightLaneSimulation.DYING) && (state !== LightLaneSimulation.GAME_OVER))) {
            return;
        }
        this._ended = true;
        this._bank();
        this._clearRun();
    }

    _clearRun() {
        if (!this._testMode.isActive()) {
            lightLaneRunSave.clear();
        }
    }

    // The scene, the pause menu, the listeners and the controls go: the menus come back. The run's coins are kept.
    _teardown() {
        this._bank();
        this._running = false;
        if (window[LightLaneGame.TEST_HANDLE] === this) {
            delete window[LightLaneGame.TEST_HANDLE];
        }
        document.removeEventListener('visibilitychange', this._onVisibility);
        // A display is kept as soon as it is built: gone even when its modal failed to open.
        if (this._pauseDisplay !== null) {
            this._closePause();
        }
        if (this._overDisplay !== null) {
            this._closeGameOver();
        }
        this._presentation.teardown();
        if (this._controls !== null) {
            this._controls.teardown();
        }
        new ScreenWakeLock().release();
        loader.reset();
    }

    // --- Pause ---

    // From the root of the pause only, as it was on the previous frame: the stacked options handle Escape as one step
    // back.
    _togglePause() {
        const state = this._simulation.getState();
        if (!this._running || ((state !== LightLaneSimulation.RUNNING) && (state !== LightLaneSimulation.COUNTDOWN))) {
            return;
        }
        if (!this._paused) {
            this._enterPause();
            return;
        }
        if (this._pauseAtRoot) {
            this._leavePause();
        }
    }

    // The run stops under the menu: simulation, controls, touch controls.
    _enterPause() {
        // Paid in now, and the run kept: a page closed while paused keeps them.
        this._bank();
        this._saveRun();
        this._paused       = true;
        this._pauseWasDown = true;
        this._pauseAtRoot  = false;
        this._controls.setVirtualPadVisible(false);
        this._pauseDisplay = new AppMenuDisplay('screen').init(true);
        // The theme blurs the run under the pause only: it no longer moves.
        this._pauseDisplay.getContainer().classList.add(LightLaneGame.FROZEN_DISPLAY_CLASS);
        this._pauseModal   = new LightLanePauseModal(this._pauseDisplay)
            .setOnResume(() => this._guard(this._leavePause))
            .setOnRestart(() => this._guard(this._restart))
            .setOnQuit(() => this.quit());
        this._pauseModal.show();
    }

    // The settings changed in the pause apply on resume, a renderer change on the next free frame; then the countdown
    // of a resume (gameplay § 8.1).
    _leavePause() {
        this._closePause();
        this._paused       = false;
        this._pauseWasDown = true;
        this._presentation.getEngine().resetDeltaClock();
        this._controls.applySettings().setVirtualPadVisible(true);
        this._sampler.discard();
        this._simulation.resume();
    }

    _restart() {
        this._bank();
        this._closePause();
        this._paused       = false;
        this._pauseWasDown = true;
        this._controls.applySettings().setVirtualPadVisible(true);
        this._newRun();
    }

    _closePause() {
        this._pauseModal?.close();
        this._pauseDisplay.destroy();
        this._pauseModal   = null;
        this._pauseDisplay = null;
        // The language may have changed in the pause's options.
        this._presentation.getHud().refreshTexts();
    }

    // A hidden page (another tab, the phone locked) pauses the run (tech § 3.1).
    _visibilityChanged() {
        if (this._running && !this._paused && (document.visibilityState === 'hidden')) {
            this._togglePause();
        }
    }

    // --- Game over ---

    // The run into the 10 best scores (if it enters them), then the modal with its rank (gameplay § 12).
    _gameOver() {
        this._unlockGallery(true);
        const simulation = this._simulation;
        const run        = {
            score:    simulation.getScore().getScore(),
            coins:    simulation.getScore().getCoins(),
            distance: Math.floor(simulation.getDistance()),
            time:     Math.floor(simulation.getRunTime())
        };
        const saved      = lightLaneScores.add(run).catch((error) => LightLaneGame._notSaved(error));

        this._overPending = true;
        this._controls.setVirtualPadVisible(false);
        saved.then((entry) => this._guard(this._showGameOver, {run: run, entry: entry}));
    }

    // The run's coins not paid into the wallet yet (gameplay § 12): at any end of the run (game over,
    // restart, quit, an error), and on a pause.
    _bank() {
        const coins = this._simulation.getScore().getCoins();
        const due   = (coins - this._banked);
        this._banked = coins;
        lightLaneWallet.add(due);
    }

    // What the HUD shows of the record.
    static _record(run) {
        return {score: run.score, distance: run.distance, coins: run.coins, time: (run.time ?? null)};
    }

    // A storage failure: the run is shown without a rank.
    static _notSaved(error) {
        console.warn('LightLaneGame - score not saved: ' + error.message);

        return null;
    }

    _showGameOver(result) {
        if (!this._running || !this._overPending) {
            return;
        }
        if ((this._best === null) || (result.run.score > this._best.score)) {
            this._best = LightLaneGame._record(result.run);
        }
        this._overDisplay = new AppMenuDisplay('screen').init(true);
        this._overModal   = new LightLaneGameOverModal(this._overDisplay)
            .setOnReplay(() => this._guard(this._replay))
            .setOnScores(() => {
                this._teardown();
                this._navigator.endGameToScores((result.entry !== null) ? result.entry.id : null);
            })
            .setOnQuit(() => this.quit());
        this._overModal.show(result.run, ((result.entry !== null) ? result.entry.rank : null), this._best.score, lightLaneWallet.getCoins());
    }

    _replay() {
        this._closeGameOver();
        this._presentation.setBest(this._best);
        this._controls.applySettings().setVirtualPadVisible(true);
        this._newRun();
    }

    _closeGameOver() {
        this._overModal?.close();
        this._overDisplay.destroy();
        this._overModal   = null;
        this._overDisplay = null;
    }

    // --- Frames ---

    _animate(timestamp) {
        if (!this._running) {
            return;
        }
        const engine = this._presentation.getEngine();
        engine.calculateDeltaTime(timestamp);
        const dt = (engine.getDeltaTime() / LightLaneTuning.MS_PER_SECOND);
        // Read on paused frames too, to keep the edge state: the pause button closes the menu from its root.
        const pauseDown = this._controls.readButtonPause();
        if (pauseDown && !this._pauseWasDown) {
            this._togglePause();
        }
        this._pauseWasDown = pauseDown;
        if (!this._running) {
            return;
        }
        this._pauseAtRoot = (this._paused && this._pauseModal.isAtRoot());
        const playing = ((this._simulation.getState() === LightLaneSimulation.RUNNING) || (this._simulation.getState() === LightLaneSimulation.COUNTDOWN));
        this._presentation.getHud().setPauseButtonShown(playing && (this._controls.getDevice() !== LightLaneSettings.DEVICE_VIRTUAL_PAD));
        if (this._paused) {
            this._presentation.present(0, true, true);
            requestAnimationFrame(this._animateCallback);
            return;
        }
        const simulation = this._simulation;
        if (simulation.getState() === LightLaneSimulation.RUNNING) {
            this._sampler.sample(simulation.getRunTime(), this._orders);
            if (this._robot !== null) {
                this._robot.update(simulation, this._orders);
            }
        } else if (this._overModal !== null) {
            // The jump order plays again (art § 10).
            if (this._sampler.sample(simulation.getRunTime(), this._orders).includes(LightLaneCommandSampler.JUMP)) {
                this._overModal.replay();
            }
            this._orders.length = 0;
        } else {
            this._sampler.discard();
            this._orders.length = 0;
        }
        const resuming = ((simulation.getState() === LightLaneSimulation.COUNTDOWN) && !simulation.isNewRun());
        simulation.advance(dt, this._orders);
        this._endRun();
        this._unlockGallery();
        this._presentation.present(dt, resuming, (this._overModal !== null));
        if ((simulation.getState() === LightLaneSimulation.GAME_OVER) && !this._overPending && (this._overModal === null)) {
            this._gameOver();
        }

        requestAnimationFrame(this._animateCallback);
    }

    // The gallery's items passed for the first time are kept at once (gameplay § 14): a run quit or crashed keeps them.
    // A write that failed is tried again with the next item passed, and at the run's end (force).
    _unlockGallery(force = false) {
        const passed = this._simulation.getPassed();
        if ((passed === this._passed) && !force) {
            return;
        }
        this._passed = passed;
        lightLaneGallery.unlock(passed).catch((error) => console.warn('LightLaneGame - gallery not saved: ' + error.message));
    }

    _guard(method, argument) {
        try {
            method.call(this, argument);
        } catch (error) {
            console.error(error);
            // Read back, the run kept could fail again.
            this._clearRun();
            // The menus come back with the error even if the teardown fails too.
            try {
                this._teardown();
            } catch (teardownError) {
                console.error(teardownError);
            }
            this._navigator.gameFailed(error);
        }
    }
}

LightLaneGame.FROZEN_DISPLAY_CLASS = 'light-lane-frozen';
// window property of the run under the test mode.
LightLaneGame.TEST_HANDLE          = 'lightLaneTest';
