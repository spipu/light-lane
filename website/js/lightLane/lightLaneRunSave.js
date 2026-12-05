/**
 * The run under way, kept for Continue (plan step 12c, user decisions): in the `run` store of the lightlane database
 * ({id, key: 'run', format, state, banked, date}), one record at most (cleared by emptying the store), and mirrored in
 * memory (the main menu asks without waiting whether there is one). Written on each pause of the run (a hidden page
 * included: the one reliable moment on a phone, a closed app does not always say so), cleared when the run ends (death,
 * quit, restart, a new run). A record of another format (LightLaneSimulation.SAVE_FORMAT) is dropped at load without a
 * word. Writes are chained: one at a time, in the order asked. Without storage (a private window), it is kept in memory
 * for the session only.
 */
class LightLaneRunSave {
    constructor() {
        this._database = null;
        this._saved    = null;
        this._writing  = Promise.resolve();
    }

    /**
     * @param {AppDatabase|null} database - the opened database holding the store, null without storage
     */
    init(database) {
        this._database = database;

        return this;
    }

    /**
     * @returns {Promise<void>} the run kept read from the store (one of another format deleted)
     */
    async load() {
        this._saved = null;
        if (this._database === null) {
            return;
        }
        const record = (await this._database.getAllByIndex(LightLaneDatabaseSchema.RUN, LightLaneDatabaseSchema.RUN_BY_KEY, LightLaneRunSave.KEY))[0];
        if (record === undefined) {
            return;
        }
        if ((record.format !== LightLaneSimulation.SAVE_FORMAT) || (record.state === null) || (typeof record.state !== 'object')) {
            this.clear();
            return;
        }
        this._saved = {state: record.state, banked: (Number.isInteger(record.banked) ? record.banked : 0)};
    }

    /**
     * @returns {boolean} a run is kept
     */
    has() {
        return (this._saved !== null);
    }

    /**
     * @returns {{state: object, banked: int}|null} the run kept (its state as LightLaneSimulation.saveState() wrote it,
     *          the coins of it already paid into the wallet), null without any
     */
    get() {
        return this._saved;
    }

    /**
     * @param {object} state  - LightLaneSimulation.saveState()
     * @param {int}    banked - the run's coins already paid into the wallet
     * @returns {Promise<void>} once written (a write that fails is told in the console; the session keeps it)
     */
    save(state, banked) {
        this._saved   = {state: state, banked: banked};
        const record  = {key: LightLaneRunSave.KEY, format: state.format, state: state, banked: banked, date: new Date().toISOString()};
        this._writing = this._writing.then(() => this._write(record));

        return this._writing;
    }

    /**
     * @returns {Promise<void>} once deleted
     */
    clear() {
        this._saved   = null;
        this._writing = this._writing.then(() => this._write(null));

        return this._writing;
    }

    async _write(record) {
        if (this._database === null) {
            return;
        }
        try {
            if (record === null) {
                await this._database.clear(LightLaneDatabaseSchema.RUN);
                return;
            }
            await this._database.upsert(LightLaneDatabaseSchema.RUN, LightLaneDatabaseSchema.RUN_BY_KEY, record);
        } catch (error) {
            console.warn('LightLaneRunSave - run not ' + ((record === null) ? 'cleared' : 'saved') + ': ' + error.message);
        }
    }
}

// The record of the run kept.
LightLaneRunSave.KEY = 'run';

const lightLaneRunSave = new LightLaneRunSave();
