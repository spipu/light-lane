/**
 * The test mode (gameplay § 13), read once from the address: ?test=<options>, options separated by ",", each "name" or
 * "name:value" (seed, tier, track, script, speed, bonus, lod, pilot, shield). Active on the local host only (localhost, 127.0.0.1): on any
 * other host, the production included, the parameter is ignored without a word. Never offered by the interface; it lets
 * the runs be checked in the browser without playing: written rows, timed orders, the robot, no death.
 */
class LightLaneTestMode {
    /**
     * @param {string} hostname - location.hostname
     * @param {string} search   - location.search
     */
    constructor(hostname, search) {
        this._active = false;
        this._seed   = null;
        this._tier   = null;
        this._track  = null;   // [{id, mirror, offset}] or null
        this._script = null;   // [{time, order}] sorted, or null
        this._pilot  = false;
        this._shield = false;
        this._speed  = null;   // a fixed speed, m/s, or null
        this._lod    = false;  // the tiles' levels of detail shown in colours
        this._bonus  = null;   // every bonus drawn of this type (a BONUS_TYPES key), or null
        if (!LightLaneTestMode.LOCAL_HOSTS.includes(hostname)) {
            return;
        }
        const value = new URLSearchParams(search).get(LightLaneTestMode.PARAMETER);
        if (value === null) {
            return;
        }
        this._active = true;
        for (const option of value.split(',').filter((text) => (text !== ''))) {
            this._read(option);
        }
    }

    /**
     * From the page's address. A bad parameter is told in the console and the game starts without the test mode (it
     * must not stop the application).
     */
    static fromLocation() {
        try {
            return new LightLaneTestMode(window.location.hostname, window.location.search).validate();
        } catch (error) {
            console.error(error.message);

            return new LightLaneTestMode(window.location.hostname, '');
        }
    }

    /**
     * Against what the game has: a tier from 0 to TIER_LAST, written rows of known patterns, a 3-lane one at an offset of
     * −1 to +1 (laid on the outer lanes: where a section of 5 has them).
     *
     * @returns {LightLaneTestMode} this
     * @throws {Error} on an option the game cannot play
     */
    validate() {
        if ((this._tier !== null) && ((this._tier < 0) || (this._tier > LightLaneTuning.TIER_LAST))) {
            throw new Error('LightLaneTestMode - tier ' + this._tier + ' out of 0..' + LightLaneTuning.TIER_LAST);
        }
        if ((this._bonus !== null) && !Object.hasOwn(LightLaneTuning.BONUS_TYPES, this._bonus)) {
            throw new Error('LightLaneTestMode - unknown bonus ' + this._bonus);
        }
        for (const row of (this._track ?? [])) {
            const pattern = LightLanePatterns.get(row.id);
            if (pattern === undefined) {
                throw new Error('LightLaneTestMode - unknown pattern ' + row.id);
            }
            if ((Math.abs(row.offset) > 1) || ((row.offset !== 0) && (pattern.lanes.length !== 3))) {
                throw new Error('LightLaneTestMode - pattern ' + row.id + ' cannot stand at offset ' + row.offset);
            }
        }

        return this;
    }

    isActive() {
        return this._active;
    }

    /**
     * @returns {int|null} the imposed seed
     */
    getSeed() {
        return this._seed;
    }

    /**
     * @returns {int|null} the tier the run starts at
     */
    getTier() {
        return this._tier;
    }

    /**
     * @returns {{id: string, mirror: boolean, offset: int}[]|null} the imposed rows, in order
     */
    getTrack() {
        return this._track;
    }

    /**
     * @returns {{time: number, order: string}[]|null} timed orders (run time in s, LightLaneTestMode.ORDERS value)
     */
    getScript() {
        return this._script;
    }

    isPilot() {
        return this._pilot;
    }

    isShield() {
        return this._shield;
    }

    // The tiles' tops coloured by level of detail: red the fine cells, green the coarser ones, blue the plain tops.
    isLod() {
        return this._lod;
    }

    /**
     * @returns {number|null} a fixed speed, m/s (0: the track stands still, to look at it), or null
     */
    getSpeed() {
        return this._speed;
    }

    /**
     * @returns {string|null} the type of every bonus drawn (where a flight cannot be flown: drawn among the others), one
     *          every BONUS_TEST_EVERY seconds, or null
     */
    getBonus() {
        return this._bonus;
    }

    _read(option) {
        const colon = option.indexOf(':');
        const name  = ((colon < 0) ? option : option.slice(0, colon));
        const value = ((colon < 0) ? '' : option.slice(colon + 1));
        switch (name) {
            case 'seed':
                this._seed = LightLaneTestMode._integer(value, name);
                break;
            case 'tier':
                this._tier = LightLaneTestMode._integer(value, name);
                break;
            case 'track':
                this._track = value.split('|').filter((id) => (id !== '')).map((row) => LightLaneTestMode._row(row));
                break;
            case 'script':
                this._script = value.split('|').filter((entry) => (entry !== '')).map((entry) => LightLaneTestMode._order(entry))
                    .sort((a, b) => (a.time - b.time));
                break;
            case 'speed':
                this._speed = LightLaneTestMode._number(value, name);
                break;
            case 'bonus':
                this._bonus = value;
                break;
            case 'lod':
                this._lod = true;
                break;
            case 'pilot':
                this._pilot = true;
                break;
            case 'shield':
                this._shield = true;
                break;
            default:
                console.warn('LightLaneTestMode - unknown option ' + name);
        }
    }

    // "<Id>", "<Id>~" (mirror), "<Id>@<offset>" (five lanes).
    static _row(text) {
        const at     = text.indexOf('@');
        const base   = ((at < 0) ? text : text.slice(0, at));
        const mirror = base.endsWith('~');

        return {
            id:     ((mirror) ? base.slice(0, -1) : base),
            mirror: mirror,
            offset: ((at < 0) ? 0 : LightLaneTestMode._integer(text.slice(at + 1), 'track offset'))
        };
    }

    // "<time>:<L|R|J|S>", nothing more.
    static _order(text) {
        const parts  = text.split(':');
        const letter = parts[1];
        const order  = (((parts.length === 2) && Object.hasOwn(LightLaneTestMode.ORDERS, letter)) ? LightLaneCommandSampler[LightLaneTestMode.ORDERS[letter]] : undefined);
        if ((order === undefined) || !LightLaneTestMode.NUMBER.test(parts[0])) {
            throw new Error('LightLaneTestMode - bad script entry ' + text);
        }

        return {time: Number(parts[0]), order: order};
    }

    // Written out in decimal digits (an empty value is refused, not read as 0).
    static _integer(text, name) {
        if (!LightLaneTestMode.INTEGER.test(text)) {
            throw new Error('LightLaneTestMode - bad ' + name + ' ' + text);
        }

        return Number(text);
    }

    // A number ≥ 0 in decimal digits.
    static _number(text, name) {
        if (!LightLaneTestMode.NUMBER.test(text)) {
            throw new Error('LightLaneTestMode - bad ' + name + ' ' + text);
        }

        return Number(text);
    }
}

LightLaneTestMode.PARAMETER   = 'test';
// The values' forms: an integer (a tier, a seed within 32 bits, an offset), a number ≥ 0 (a speed, a time).
LightLaneTestMode.INTEGER     = /^-?\d{1,9}$/;
LightLaneTestMode.NUMBER      = /^\d{1,6}(\.\d+)?$/;
LightLaneTestMode.LOCAL_HOSTS = Object.freeze(['localhost', '127.0.0.1']);
// Script letters → the names of the orders' constants (LightLaneCommandSampler, read when a script is parsed).
LightLaneTestMode.ORDERS      = Object.freeze({L: 'LEFT', R: 'RIGHT', J: 'JUMP', S: 'SLIDE'});
