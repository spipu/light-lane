/**
 * Entry point of the menus: instantiates the display, opens the database, reads the settings (their language reaches
 * the translator before the first screen is built) and handles the navigation between the screens (modelled on
 * RacingMenuNavigator).
 */
class LightLaneMenuNavigator {
    constructor() {
        this._display          = new AppMenuDisplay('screen', AppMenuDisplay.LANDSCAPE);
        // A newer version opened in another tab closes the base: this tab's code is out of date, it reloads at once (user
        // decision, even in a run); an upgrade that waits for the other tabs says so.
        this._database         = new AppDatabase(LightLaneDatabaseSchema.build())
            .setOnClosed(() => window.location.reload())
            .setOnBlocked(() => new AppMenuModal(this._display).info(appTranslator.get('menu.storageBlocked')));
        this._mainMenuScreen   = new MainMenuScreen(this, this._display);
        this._bestScoresScreen = new BestScoresScreen(this, this._display);
        this._galleryScreen    = new GalleryScreen(this, this._display);
        this._currentScreen    = null;
        // Read once: the test mode of the local host (gameplay § 13), inactive anywhere else.
        this._testMode         = LightLaneTestMode.fromLocation();
    }

    // A storage failure keeps the default settings and the scores of the session only: the menu still opens, with a
    // notice.
    start() {
        this._display.init();
        this._database.open()
            .then(() => lightLaneSettings.init(this._database))
            .then(() => lightLaneScores.init(this._database))
            .then(() => lightLaneGallery.init(this._database).load())
            .then(() => lightLaneWallet.init(this._database).load())
            .then(() => lightLaneRunSave.init(this._database).load())
            .then(() => true, (error) => {
                console.warn('LightLaneMenuNavigator - storage unavailable: ' + error.message);
                lightLaneScores.init(null);
                lightLaneGallery.init(null);
                lightLaneWallet.init(null);
                lightLaneRunSave.init(null);
                return false;
            })
            .then((storageReady) => {
                lightLaneSettings.applyToTranslator(appTranslator);
                this.showMainMenu();
                if (!storageReady) {
                    new AppMenuModal(this._display).info(appTranslator.get('menu.storageUnavailable'));
                }
            })
            .catch((error) => {
                console.error(error);
            });

        return this;
    }

    /**
     * @returns {boolean} a run is kept to continue (plan step 12c; never under the test mode, which keeps none)
     */
    canContinue() {
        return (!this._testMode.isActive() && lightLaneRunSave.has());
    }

    // The run kept read back (Continue).
    continueGame() {
        this.startGame(lightLaneRunSave.get());
    }

    /**
     * The run replaces the menus (modelled on RacingMenuNavigator.startRace).
     *
     * @param {{state: object, banked: int}|null} saved - the run kept to read back, null for a new run
     */
    startGame(saved = null) {
        this._switchTo(null);
        // The run resets the loader: the gallery's objects go.
        LightLaneGalleryView.unload();
        this._display.destroy();
        new LightLaneGame(this, this._testMode).start(saved).catch((error) => {
            console.error(error);
            this.gameFailed(error);
        });
    }

    // The run quit: the main menu.
    endGame() {
        this._display.init();
        this.showMainMenu();
    }

    /**
     * @param {int|null} highlighted - the run just over, highlighted in the best scores
     */
    endGameToScores(highlighted) {
        this._display.init();
        this.openBestScores(highlighted);
    }

    /**
     * @param {Error} error - what stopped the run
     */
    gameFailed(error) {
        this._display.init();
        this.showMainMenu();
        new AppMenuModal(this._display).showError(appTranslator.get('game.failed'), error.message);
    }

    showMainMenu() {
        this._switchTo(this._mainMenuScreen);
    }

    /**
     * @param {int|null} highlighted - the id of the score to highlight (the run just over), null for none
     */
    openBestScores(highlighted = null) {
        this._bestScoresScreen.setHighlighted(highlighted);
        this._switchTo(this._bestScoresScreen);
    }

    openGallery() {
        this._switchTo(this._galleryScreen);
    }

    _switchTo(screen) {
        if (this._currentScreen !== null) {
            this._currentScreen.hide();
        }
        this._currentScreen = screen;
        if (screen !== null) {
            screen.show();
        }
    }
}

// The brand, never translated.
LightLaneMenuNavigator.BRAND = 'Light Lane';
