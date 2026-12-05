/**
 * The run, without the engine, the DOM or the loader (it runs in Node for the bench): fixed steps of 1/120 s fed by an
 * accumulator (gameplay § 1), the states of gameplay § 8.1 it owns (COUNTDOWN, RUNNING, DYING, GAME_OVER; the pause is
 * the game's), the tier and the speed of the difficulty (§ 9.1, LightLaneDifficulty), the runner (LightLaneRunner), the track
 * (LightLaneTrackGenerator), its enemies moved each step, the Sentinel (LightLaneSentinel), the collisions in the order of
 * § 5.1 (gaps and void, obstacles, enemies in relative positions, shots, pick-ups; one collision a step),
 * the bonuses and their times (gameplay § 11.2: double score, magnet, shield, jump boots, flight), the score
 * (LightLaneRunScore). The one-shot events go to getEvents(), read and emptied by the presentation. The
 * presentation reads the getters, never writes. No allocation per step once the pools are warm.
 *
 * The test mode's shield: a death is counted instead of played; a fall puts the runner back on lane 0, SHIELD_FALL_SKIP
 * ahead (at the same z it would fall again at once when the gap is on lane 0).
 */
class LightLaneSimulation {
    constructor() {
        this._state         = LightLaneSimulation.COUNTDOWN;
        this._newRun        = true;
        this._accumulator   = 0;
        this._countdown     = 0;
        this._runTime       = 0;
        this._z             = 0;
        this._previous      = {x: 0, y: 0, z: 0, height: LightLaneTuning.RUNNER_HEIGHT};
        this._distance      = 0;
        this._tier          = 0;
        this._speed         = 0;
        this._rampFrom      = 0;
        this._rampTime      = 0;
        this._score         = new LightLaneRunScore();
        this._events        = new LightLaneEvents();
        this._generator     = new LightLaneTrackGenerator();
        this._sentinel      = new LightLaneSentinel();
        this._runner        = new LightLaneRunner({
            laneExists:       (lane) => this.laneExists(lane),
            standingCutsGate: () => this._standingCutsGate()
        });
        this._death         = null;
        this._dyingTime     = 0;
        this._fallSpeed     = 0;
        this._fallForward   = 0;
        this._shield        = false;
        this._fixedSpeed    = null;
        this._shieldDeaths  = 0;
        this._stumbled      = false;  // a stumble this step: a second one in the same step is the same (one collision a step)
        this._passed        = 0;      // the gallery's items passed this run (gameplay § 14), a bit each (GALLERY_ITEMS)
        this._sentinelSeen  = false;  // the Sentinel's pass under way was seen
        this._pending       = [];     // orders received, handed to the next running step
        // The bonuses (BONUS_TYPES): their time left (0: off), the run time they came on (the HUD's order).
        this._bonusLeft     = LightLaneSimulation._byBonus();
        this._bonusStart    = LightLaneSimulation._byBonus();
        this._invulnerable  = 0;      // time left of nothing touching the runner, after the shield took a hit
        // Boxes reused every step.
        this._sweep         = {x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0};
        this._before        = {x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0};
        this._reach         = {x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0};
        this._standing      = {x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0};
    }

    /**
     * A new run: everything back to its start, the countdown of a new run.
     *
     * @param {{tier?: int, seed?: int, track?: object[]|null, shield?: boolean, speed?: number|null, bonus?: string|null, locked?: boolean}} options -
     *        speed: the test mode's fixed speed; bonus: the test mode's bonus type; locked: the bench's locked tier (its speed fixed)
     */
    newRun(options = {}) {
        const tier = (options.tier ?? 0);

        this._z             = LightLaneDifficulty.tierStart(tier);
        this._runner.reset();
        this._savePrevious();
        this._runTime       = 0;
        this._distance      = 0;
        this._tier          = tier;
        this._speed         = LightLaneDifficulty.targetSpeed(this._z);
        this._rampFrom      = this._speed;
        this._rampTime      = LightLaneTuning.TIER_RAMP_SECONDS;
        this._accumulator   = 0;
        this._death         = null;
        this._shield        = (options.shield === true);
        this._fixedSpeed    = (options.speed ?? ((options.locked === true) ? LightLaneDifficulty.tierSpeed(tier) : null));
        this._shieldDeaths  = 0;
        this._passed        = 0;
        this._sentinelSeen  = false;
        this._invulnerable  = 0;
        for (const type of LightLaneSimulation.BONUSES) {
            this._bonusLeft[type]  = 0;
            this._bonusStart[type] = 0;
        }
        this._score.reset();
        this._events.clear();
        const seed          = (options.seed ?? LightLaneRandom.freshSeed());
        // The bench's locked tier (generation § 8.3): its catalogue and its speed, fixed.
        this._generator.lockTier((options.locked === true) ? tier : null).setFixedSpeed(options.speed ?? null).setBonusType(options.bonus ?? null);
        this._generator.reset(seed, this._z, (options.track ?? null));
        this._sentinel.reset(seed);
        this._generator.update(this._z);
        // The bikes laid at the start where they really are (they do not move during the countdown).
        this._moveEnemies(this._runner.getSpeedFactor());
        this._startCountdown(true);

        return this;
    }

    // The countdown of a resume: the world stays as it was.
    resume() {
        this._startCountdown(false);

        return this;
    }

    /**
     * @param {number}   dt     - time elapsed, s (bounded by the engine)
     * @param {string[]} orders - the orders of this frame (LightLaneCommandSampler), dropped outside RUNNING; handed to
     *                            the next running step
     */
    advance(dt, orders) {
        // Kept until a running step takes them: a frame shorter than a step (above 120 Hz) runs none.
        if (this._state === LightLaneSimulation.RUNNING) {
            for (const order of orders) {
                this._pending.push(order);
            }
        } else {
            this._pending.length = 0;
        }
        this._accumulator += dt;
        while (this._accumulator >= LightLaneTuning.STEP_SECONDS) {
            this._accumulator -= LightLaneTuning.STEP_SECONDS;
            this._step(LightLaneTuning.STEP_SECONDS);
        }
        return this;
    }

    getState() {
        return this._state;
    }

    isNewRun() {
        return this._newRun;
    }

    /**
     * @returns {string|null} what the countdown shows now: '3', '2', '1', LightLaneSimulation.GO, or null
     */
    getCountdownLabel() {
        if (this._state !== LightLaneSimulation.COUNTDOWN) {
            return null;
        }
        const digits = LightLaneTuning.COUNTDOWN_DIGITS;
        const index  = Math.floor(this._countdown / LightLaneTuning.COUNTDOWN_DIGIT_TIME);

        return ((index < digits.length) ? String(digits[index]) : LightLaneSimulation.GO);
    }

    /**
     * @returns {number} 0 → 1 across the label shown (the HUD's zoom)
     */
    getCountdownPhase() {
        const digitsTime = (LightLaneTuning.COUNTDOWN_DIGITS.length * LightLaneTuning.COUNTDOWN_DIGIT_TIME);
        if (this._countdown < digitsTime) {
            return ((this._countdown % LightLaneTuning.COUNTDOWN_DIGIT_TIME) / LightLaneTuning.COUNTDOWN_DIGIT_TIME);
        }

        return Math.min(1, ((this._countdown - digitsTime) / LightLaneTuning.COUNTDOWN_GO_TIME));
    }

    getRunTime() {
        return this._runTime;
    }

    getX() {
        return this._runner.getX();
    }

    getY() {
        return this._runner.getY();
    }

    getZ() {
        return this._z;
    }

    /**
     * @returns {LightLaneRunner} read only
     */
    getRunner() {
        return this._runner;
    }

    getSpeed() {
        return this._speed;
    }

    getTier() {
        return this._tier;
    }

    // Metres run (a fall's drift after the death does not count).
    getDistance() {
        return this._distance;
    }

    /**
     * @returns {LightLaneRunScore}
     */
    getScore() {
        return this._score;
    }

    /**
     * @returns {LightLaneEvents} the events since the last clear(), the reader clears them
     */
    getEvents() {
        return this._events;
    }

    /**
     * @returns {LightLaneTrackGenerator} read only
     */
    getTrack() {
        return this._generator;
    }

    /**
     * @returns {LightLaneSentinel} read only
     */
    getSentinel() {
        return this._sentinel;
    }

    /**
     * The whole state of another simulation copied into this one, track, generator and random sources included (the
     * robot plays copies ahead): no allocation once the pools have grown to the other's size.
     *
     * @param {LightLaneSimulation} other
     * @returns {LightLaneSimulation} this
     */
    copyFrom(other) {
        this._state        = other._state;
        this._newRun       = other._newRun;
        this._accumulator  = other._accumulator;
        this._countdown    = other._countdown;
        this._runTime      = other._runTime;
        this._z            = other._z;
        this._previous.x      = other._previous.x;
        this._previous.y      = other._previous.y;
        this._previous.z      = other._previous.z;
        this._previous.height = other._previous.height;
        this._distance     = other._distance;
        this._tier         = other._tier;
        this._speed        = other._speed;
        this._rampFrom     = other._rampFrom;
        this._rampTime     = other._rampTime;
        this._death        = other._death;
        this._dyingTime    = other._dyingTime;
        this._fallSpeed    = other._fallSpeed;
        this._fallForward  = other._fallForward;
        this._shield       = other._shield;
        this._fixedSpeed   = other._fixedSpeed;
        this._shieldDeaths = other._shieldDeaths;
        this._stumbled     = other._stumbled;
        this._passed       = other._passed;
        this._sentinelSeen = other._sentinelSeen;
        this._invulnerable = other._invulnerable;
        for (const type of LightLaneSimulation.BONUSES) {
            this._bonusLeft[type]  = other._bonusLeft[type];
            this._bonusStart[type] = other._bonusStart[type];
        }
        this._pending.length = 0;
        for (const order of other._pending) {
            this._pending.push(order);
        }
        this._score.copyFrom(other._score);
        this._runner.copyFrom(other._runner);
        this._generator.copyFrom(other._generator);
        this._sentinel.copyFrom(other._sentinel);
        this._events.clear();

        return this;
    }

    /**
     * The run saved (plan step 12c, Continue): a plain object, its format first; written on a pause (it allocates),
     * read back by loadState() in this version or a later one of the same format. The orders not yet taken and the
     * events are not kept.
     *
     * @returns {object}
     */
    saveState() {
        const state      = LightLaneSaveFields.write(this, LightLaneSimulation.SAVED, {format: LightLaneSimulation.SAVE_FORMAT});
        state.previous   = Object.assign({}, this._previous);
        state.bonusLeft  = Object.assign({}, this._bonusLeft);
        state.bonusStart = Object.assign({}, this._bonusStart);
        state.score      = this._score.writeState();
        state.runner     = this._runner.writeState();
        state.generator  = this._generator.writeState();
        state.sentinel   = this._sentinel.writeState();

        return state;
    }

    /**
     * @param {object} state - as saveState() wrote it
     * @returns {boolean} false when it cannot be read (another format, a pattern unknown to this version): this
     *          simulation is then left as it was
     */
    loadState(state) {
        if ((state === null) || (typeof state !== 'object') || (state.format !== LightLaneSimulation.SAVE_FORMAT)) {
            return false;
        }
        if (!this._generator.readState(state.generator)) {
            return false;
        }
        LightLaneSaveFields.read(this, LightLaneSimulation.SAVED, state);
        Object.assign(this._previous, state.previous);
        for (const type of LightLaneSimulation.BONUSES) {
            this._bonusLeft[type]  = state.bonusLeft[type];
            this._bonusStart[type] = state.bonusStart[type];
        }
        this._score.readState(state.score);
        this._runner.readState(state.runner);
        this._sentinel.readState(state.sentinel);
        this._pending.length = 0;
        this._events.clear();

        return true;
    }

    /**
     * @param {string} type - a BONUS_TYPES key
     * @returns {number} its time left, s (0: off)
     */
    getBonusLeft(type) {
        return this._bonusLeft[type];
    }

    /**
     * @param {string} type - a BONUS_TYPES key
     * @returns {boolean} it is on
     */
    isBonusOn(type) {
        return (this._bonusLeft[type] > 0);
    }

    /**
     * @param {string} type - a BONUS_TYPES key, on
     * @returns {number} the run time it came on (picked up again, it keeps its place)
     */
    getBonusStart(type) {
        return this._bonusStart[type];
    }

    // Nothing touches the runner a while after the shield took a hit.
    isInvulnerable() {
        return (this._invulnerable > 0);
    }

    /**
     * @returns {int} the gallery's items passed this run (gameplay § 14), a bit each in the order of GALLERY_ITEMS
     */
    getPassed() {
        return this._passed;
    }

    /**
     * @returns {string|null} the death under way or done (LightLaneRunner.DEATH_*), null while alive
     */
    getDeath() {
        return this._death;
    }

    // Deaths counted instead of played, under the test mode's shield.
    getShieldDeaths() {
        return this._shieldDeaths;
    }

    /**
     * @param {int} lane
     * @returns {boolean} the lane exists at the runner's z (the section there, generation § 3)
     */
    laneExists(lane) {
        return this._generator.laneExistsAt(lane, this._z);
    }

    _startCountdown(newRun) {
        this._state     = LightLaneSimulation.COUNTDOWN;
        this._newRun    = newRun;
        this._countdown = 0;
    }

    _step(dt) {
        switch (this._state) {
            case LightLaneSimulation.COUNTDOWN:
                this._countdown += dt;
                if (this._countdown >= ((LightLaneTuning.COUNTDOWN_DIGITS.length * LightLaneTuning.COUNTDOWN_DIGIT_TIME) + LightLaneTuning.COUNTDOWN_GO_TIME)) {
                    this._state = LightLaneSimulation.RUNNING;
                    this._events.add(LightLaneEvents.START);
                }
                return;
            case LightLaneSimulation.RUNNING:
                this._run(dt);
                return;
            case LightLaneSimulation.DYING:
                this._die(dt);
                return;
            default:
        }
    }

    // A running step, in the order of gameplay § 5.1: move, gaps, obstacles, pick-ups; the bonuses' times. Flying high
    // (above FLIGHT_SAFE), nothing touches the runner.
    _run(dt) {
        const runner = this._runner;
        this._savePrevious();
        runner.step(dt, ((this._pending.length > 0) ? this._pending : null), this._events);
        this._pending.length = 0;
        this._runTime += dt;
        this._updateSpeed(dt);
        const metres = (this._speed * runner.getSpeedFactor() * dt);
        this._z        += metres;
        this._distance += metres;
        this._score.addDistance(metres, this.isBonusOn(LightLaneSimulation.DOUBLE));
        this._generator.update(this._z);
        this._moveEnemies(runner.getSpeedFactor());
        this._stumbled = false;
        const high     = (runner.isFlying() && (runner.getY() > LightLaneTuning.FLIGHT_SAFE));
        if (this._checkGaps() || (!high && (this._checkObstacles() || this._checkEnemies() || this._checkTrails())) || this._checkShots(dt, high)) {
            return;
        }
        this._pullCoins(dt, metres);
        this._checkPickUps();
        this._checkPassed();
        this._tickBonuses(dt);
    }

    // The bonuses' times run out (the shield's taken by a hit, elsewhere): the boots come off.
    _tickBonuses(dt) {
        this._invulnerable = Math.max(0, (this._invulnerable - dt));
        for (const type of LightLaneSimulation.BONUSES) {
            if (this._bonusLeft[type] <= 0) {
                continue;
            }
            this._bonusLeft[type] -= dt;
            if (this._bonusLeft[type] > 0) {
                continue;
            }
            this._bonusLeft[type] = 0;
            if (type === LightLaneSimulation.BOOTS) {
                this._runner.setBoots(false);
            }
            this._events.add(LightLaneEvents.BONUS_END, type);
        }
    }

    // A bonus picked up (gameplay § 11.2): its time from the start again; the boots on, the flight started.
    _startBonus(type) {
        if (this._bonusLeft[type] <= 0) {
            this._bonusStart[type] = this._runTime;
        }
        this._bonusLeft[type] = LightLaneTuning.BONUS_TIME[type];
        if (type === LightLaneSimulation.BOOTS) {
            this._runner.setBoots(true);
        }
        if (type === LightLaneSimulation.FLIGHT) {
            this._runner.startFlight();
        }
    }

    /**
     * The shield, or the time after it when nothing touches the runner (gameplay § 11.2): what would kill or make stumble
     * is taken; the shield is then gone and the runner invulnerable for SHIELD_INVULNERABLE. A fall is not taken.
     *
     * @returns {boolean} the hit is taken
     */
    _shielded() {
        if (this._invulnerable > 0) {
            return true;
        }
        if (this._bonusLeft[LightLaneSimulation.SHIELD] <= 0) {
            return false;
        }
        this._bonusLeft[LightLaneSimulation.SHIELD] = 0;
        this._invulnerable = LightLaneTuning.SHIELD_INVULNERABLE;
        this._events.add(LightLaneEvents.SHIELD_HIT);

        return true;
    }

    // An element hit under the shield: from the side, the lane change goes back (the element stays); else it shatters.
    _ward(entity, entry) {
        if (entry === LightLaneCollision.SIDE) {
            this._runner.cancelLaneChange();
            return;
        }
        entity.shatter();
        this._events.add(LightLaneEvents.SHATTER, null, entity);
    }

    // The magnet (gameplay § 11.2): a coin within MAGNET_ACROSS across and MAGNET_AHEAD ahead flies to the runner's centre
    // at MAGNET_SPEED relative; once caught it keeps flying, the magnet over or not.
    _pullCoins(dt, metres) {
        const magnet = this.isBonusOn(LightLaneSimulation.MAGNET);
        const runner = this._runner;
        const x      = runner.getX();
        const y      = (runner.getY() + (runner.getHeight() / 2));
        for (const entity of this._generator.getActive()) {
            if ((entity.getKind() !== LightLaneEntity.COIN) || entity.isTaken()) {
                continue;
            }
            const dz = (entity.getZ() - this._z);
            if (!entity.isPulled() && !(magnet && (Math.abs(entity.getX() - x) <= LightLaneTuning.MAGNET_ACROSS) && (dz > 0) && (dz <= LightLaneTuning.MAGNET_AHEAD))) {
                continue;
            }
            entity.pull(x, y, this._z, metres, (LightLaneTuning.MAGNET_SPEED * dt));
        }
    }

    // The gallery's items passed alive (gameplay § 14): an element's back behind the runner (an element already hit, under
    // the test mode's shield, does not count), the end of a Sentinel's pass, GALLERY_RUNNER_DISTANCE run.
    _checkPassed() {
        const items = LightLaneTuning.GALLERY_ITEMS;
        if (this._distance >= LightLaneTuning.GALLERY_RUNNER_DISTANCE) {
            this._passed |= LightLaneSimulation.galleryBit(LightLaneSimulation.GALLERY_RUNNER);
        }
        const active = this._sentinel.isActive();
        if (this._sentinelSeen && !active) {
            this._passed |= LightLaneSimulation.galleryBit(LightLaneSimulation.GALLERY_SENTINEL);
        }
        this._sentinelSeen = active;
        if (this._passed === ((1 << items.length) - 1)) {
            return;
        }
        const behind = (this._z - LightLaneTuning.RUNNER_HALF_DEPTH);
        for (const entity of this._generator.getActive()) {
            const kind = LightLaneSimulation.GALLERY_KINDS[entity.getKind()];
            const item = (((kind === LightLaneSimulation.GALLERY_BIKE) && entity.hasTrail()) ? LightLaneSimulation.GALLERY_BIKE_TRAIL : kind);
            if ((item === undefined) || entity.isHit() || (entity.getBox().z1 >= behind)) {
                continue;
            }
            this._passed |= LightLaneSimulation.galleryBit(item);
        }
    }

    /**
     * @param {string} item - one of LightLaneTuning.GALLERY_ITEMS
     * @returns {int} its bit in the mask of the items passed
     */
    static galleryBit(item) {
        return (1 << LightLaneTuning.GALLERY_ITEMS.indexOf(item));
    }

    // The enemies follow the runner's advance (generation § 5); a stalker that starts announcing its move says so
    // (gameplay § 6.2: the announce's sound).
    _moveEnemies(factor) {
        const speed = (this._speed * factor);
        for (const entity of this._generator.getActive()) {
            if (!entity.isEnemy()) {
                continue;
            }
            const warned = entity.isWarning();
            entity.moveEnemy(this._z, speed);
            if (!warned && entity.isWarning()) {
                this._events.add(LightLaneEvents.ANNOUNCE, entity.getKind(), entity);
            }
        }
    }

    // An enemy's box against the runner's in relative positions (gameplay § 5.1): the runner swept over its move
    // relative to the enemy (the enemy's front moved back by its own move), classified against the enemy's box of the
    // step before.
    _checkEnemies() {
        const runner = this._runner;
        const before = LightLaneCollision.runnerBox(this._before, this._previous.x, this._previous.y, this._previous.height, this._previous.z, this._previous.z);
        for (const entity of this._generator.getActive()) {
            if (!entity.isEnemy() || entity.isHit()) {
                continue;
            }
            const moved = (entity.getBox().z0 - entity.getPrevBox().z0);
            const sweep = LightLaneCollision.runnerBox(this._sweep, runner.getX(), runner.getY(), runner.getHeight(), (this._previous.z + moved), this._z);
            if (!LightLaneCollision.overlaps(sweep, entity.getBox())) {
                continue;
            }
            const entry = LightLaneCollision.entry(before, entity.getPrevBox());
            // Already inside (after a side stumble): the next enemy is still checked, as for the other elements.
            if (LightLaneCollision.outcome(entity.getKind(), entry) === LightLaneCollision.IGNORE) {
                continue;
            }
            if (this._collide(entity, entry)) {
                return true;
            }
            // One collision a step.
            return false;
        }

        return false;
    }

    // A bike's light trail (from TRAIL_TIER): a thin wall TRAIL_HEIGHT high along the path it left behind its back; the
    // runner's box touching it, or crossing it since the step before, under its top: a shock. A jump clears it.
    _checkTrails() {
        const runner = this._runner;
        if (runner.getY() >= LightLaneTuning.TRAIL_HEIGHT) {
            return false;
        }
        const reach = (LightLaneTuning.RUNNER_HALF_WIDTH + (LightLaneTuning.TRAIL_THICK / 2));
        const x     = runner.getX();
        const z     = this._z;
        for (const entity of this._generator.getActive()) {
            // Already dealt with (the test mode's shield counts one death a bike).
            if (!entity.hasTrail() || entity.isHit()) {
                continue;
            }
            const start = entity.getTrailStart();
            if ((z < start) || (z > (start + LightLaneTuning.TRAIL_LENGTH))) {
                continue;
            }
            // A crossing since the step before only counts when the runner was already beside the trail then (passing the
            // bike's back, the bike's path there says nothing of a trail).
            const side    = (x - entity.trailX(z));
            const beside  = (this._previous.z >= entity.getPrevTrailStart());
            const crossed = (beside && (((this._previous.x - entity.trailX(this._previous.z)) * side) < 0));
            if ((Math.abs(side) < reach) || crossed) {
                // Under the shield the bike and its trail shatter.
                if (this._shielded()) {
                    this._ward(entity, LightLaneCollision.FRONT);
                    return false;
                }
                entity.markHit();
                this._kill(LightLaneRunner.DEATH_SHOCK);
                return true;
            }
        }

        return false;
    }

    // The Sentinel's pass starts where the generator planned it (its number of attacks by that place); its shots
    // (gameplay § 7): a strike kills (a shock), a sweep makes stumble (the lane change goes on); `high`: flying above
    // them (none is ever planned there), nothing touches.
    _checkShots(dt, high) {
        const at = this._generator.takeSentinel(this._z);
        if (at !== null) {
            this._sentinel.start(this._runner.getX(), at);
        }
        const outcome = this._sentinel.step(dt, this._runner, this._events);
        if (high || (outcome === null) || this._shielded()) {
            return false;
        }
        if (outcome === LightLaneSentinel.KILL) {
            this._kill(LightLaneRunner.DEATH_SHOCK);
            return true;
        }
        if ((outcome === LightLaneSentinel.STUMBLE) && this._stumble(false)) {
            return true;
        }

        return false;
    }

    // A gap, or the void past the track's edge (an outer lane that ended, generation § 3).
    _checkGaps() {
        const runner = this._runner;
        const x      = runner.getX();
        const y      = runner.getY();
        for (const entity of this._generator.getActive()) {
            if ((entity.getKind() === LightLaneEntity.GAP) && LightLaneCollision.fallsInto(entity.getBox(), x, y, this._z)) {
                // Fallen into (under the test mode's shield too): not passed, for the gallery (gameplay § 14).
                entity.markHit();
                this._kill(LightLaneRunner.DEATH_FALL);
                return true;
            }
        }
        const outer = LightLaneTrackGenerator.OUTER;
        const last  = ((this._generator.laneExistsAt(outer, this._z)) ? outer : LightLaneTrackGenerator.MIDDLE);
        const edge  = ((last * LightLaneTuning.LANE_WIDTH) + (LightLaneTuning.LANE_WIDTH / 2));
        if ((y <= LightLaneTuning.VOID_FEET) && (Math.abs(x) > edge)) {
            this._kill(LightLaneRunner.DEATH_FALL);
            return true;
        }

        return false;
    }

    _checkObstacles() {
        const runner = this._runner;
        const sweep  = LightLaneCollision.runnerBox(this._sweep, runner.getX(), runner.getY(), runner.getHeight(), this._previous.z, this._z);
        const before = LightLaneCollision.runnerBox(this._before, this._previous.x, this._previous.y, this._previous.height, this._previous.z, this._previous.z);
        for (const entity of this._generator.getActive()) {
            if (entity.isHit() || !entity.isObstacle() || entity.isEnemy() || (entity.getKind() === LightLaneEntity.GAP) || !LightLaneCollision.overlaps(sweep, entity.getBox())) {
                continue;
            }
            const entry = LightLaneCollision.entry(before, entity.getBox());
            if (LightLaneCollision.outcome(entity.getKind(), entry) === LightLaneCollision.IGNORE) {
                continue;
            }
            if (this._collide(entity, entry)) {
                return true;
            }
            // One collision a step.
            return false;
        }

        return false;
    }

    /**
     * What an entry into an element does (gameplay § 5.2). Already inside (the step before overlapped too): nothing new.
     * A side entry is not marked: the element stays solid, each new try from the side is a new stumble (the second
     * while fragile kills).
     *
     * @returns {boolean} the runner died
     */
    _collide(entity, entry) {
        const runner  = this._runner;
        const outcome = LightLaneCollision.outcome(entity.getKind(), entry);
        if (outcome === LightLaneCollision.IGNORE) {
            return false;
        }
        if (this._shielded()) {
            this._ward(entity, entry);
            return false;
        }
        if (outcome === LightLaneCollision.DEATH) {
            entity.markHit();
            this._kill(LightLaneRunner.DEATH_SHOCK);
            return true;
        }
        if (outcome === LightLaneCollision.STUMBLE_LAND) {
            // Landed on it, on its feet behind it: done with this element.
            entity.markHit();
            runner.land();
        }

        return this._stumble((entry === LightLaneCollision.SIDE), entity);
    }

    /**
     * A stumble (gameplay § 3.7), once a step (§ 5.1: an element and a sweep met on the same step make one stumble, not
     * a trip; the checks still all run, an element skipped would be met as already inside on the next step).
     *
     * @returns {boolean} the runner died (the second while fragile)
     */
    _stumble(side, entity = null) {
        if (this._stumbled) {
            return false;
        }
        this._stumbled = true;
        if (this._runner.stumble(side)) {
            this._kill(LightLaneRunner.DEATH_TRIP);
            return true;
        }
        this._events.add(LightLaneEvents.STUMBLE, null, entity);

        return false;
    }

    // Coins and bonuses whose centre comes into the runner's box widened by COIN_REACH (gameplay § 11).
    _checkPickUps() {
        const runner = this._runner;
        const reach  = LightLaneCollision.runnerBox(this._reach, runner.getX(), runner.getY(), runner.getHeight(), this._previous.z, this._z, LightLaneTuning.COIN_REACH);
        for (const entity of this._generator.getActive()) {
            const kind = entity.getKind();
            if (((kind !== LightLaneEntity.COIN) && (kind !== LightLaneEntity.BONUS)) || entity.isTaken() || !LightLaneCollision.picks(reach, entity)) {
                continue;
            }
            entity.take(this._runTime, (entity.getZ() - this._z));
            if (kind === LightLaneEntity.BONUS) {
                this._startBonus(entity.getCode());
                this._events.add(LightLaneEvents.BONUS, entity.getCode(), entity);
                continue;
            }
            this._score.addCoin(LightLaneTuning.COIN_POINTS, this.isBonusOn(LightLaneSimulation.DOUBLE));
            this._events.add(LightLaneEvents.COIN, null, entity);
        }
    }

    // The standing box at the runner's place cuts a gate (a slide goes on, a jump waits: gameplay § 3.5).
    _standingCutsGate() {
        const runner = this._runner;
        const box    = LightLaneCollision.runnerBox(this._standing, runner.getX(), runner.getY(), LightLaneTuning.RUNNER_HEIGHT, this._z, this._z);
        for (const entity of this._generator.getActive()) {
            if ((entity.getKind() === LightLaneEntity.GATE) && LightLaneCollision.overlaps(box, entity.getBox())) {
                return true;
            }
        }

        return false;
    }

    _kill(death) {
        if (this._shield) {
            this._shieldDeaths++;
            if (death === LightLaneRunner.DEATH_FALL) {
                const runner = this._runner;
                runner.reset();
                // Past the gap it fell into, on lane 0.
                this._z += LightLaneTuning.SHIELD_FALL_SKIP;
            }
            return;
        }
        this._state       = LightLaneSimulation.DYING;
        this._death       = death;
        this._dyingTime   = 0;
        this._fallSpeed   = 0;
        this._fallForward = (this._speed * this._runner.getSpeedFactor());
        this._events.add(LightLaneEvents.DEATH, death);
    }

    // Dying: the runner stopped, except in a fall: its speed ahead carries on, decaying fast (inertia), as it goes down
    // under the jump's gravity; then the game is over. The score no longer counts.
    _die(dt) {
        this._dyingTime += dt;
        if (this._death === LightLaneRunner.DEATH_FALL) {
            this._fallSpeed   += (LightLaneTuning.FALL_GRAVITY * dt);
            this._fallForward *= Math.exp(-LightLaneTuning.FALL_FORWARD_DECAY * dt);
            this._z           += (this._fallForward * dt);
            this._runner.drop(this._fallSpeed * dt);
        }
        if (this._dyingTime >= LightLaneTuning.DYING_TIME[this._death]) {
            this._state = LightLaneSimulation.GAME_OVER;
        }
    }

    // A value for each bonus type, 0.
    static _byBonus() {
        const values = {};
        for (const type of LightLaneSimulation.BONUSES) {
            values[type] = 0;
        }

        return values;
    }

    _savePrevious() {
        const runner          = this._runner;
        this._previous.x      = runner.getX();
        this._previous.y      = runner.getY();
        this._previous.z      = this._z;
        this._previous.height = runner.getHeight();
    }

    _updateSpeed(dt) {
        // The test mode's fixed speed (gameplay § 13).
        if (this._fixedSpeed !== null) {
            this._speed = this._fixedSpeed;
            return;
        }
        const tier = LightLaneDifficulty.tierAt(this._z);
        if (tier !== this._tier) {
            this._tier     = tier;
            this._rampFrom = this._speed;
            this._rampTime = 0;
        }
        // The start's rise sets the speed itself; no tier ramp is under way when it ends.
        if (LightLaneDifficulty.isStarting(this._z)) {
            this._speed    = LightLaneDifficulty.startSpeed(this._z);
            this._rampTime = LightLaneTuning.TIER_RAMP_SECONDS;
            return;
        }
        const target   = LightLaneDifficulty.tierSpeed(this._tier);
        this._rampTime = Math.min(LightLaneTuning.TIER_RAMP_SECONDS, (this._rampTime + dt));
        this._speed    = (this._rampFrom + ((target - this._rampFrom) * (this._rampTime / LightLaneTuning.TIER_RAMP_SECONDS)));
    }
}

LightLaneSimulation.COUNTDOWN = 'countdown';
LightLaneSimulation.RUNNING   = 'running';
LightLaneSimulation.DYING     = 'dying';
LightLaneSimulation.GAME_OVER = 'gameOver';
LightLaneSimulation.GO        = 'go';
// The bonus types (BONUS_TYPES), and those the simulation acts on.
LightLaneSimulation.BONUSES = Object.freeze(Object.keys(LightLaneTuning.BONUS_TIME));
LightLaneSimulation.DOUBLE  = 'double';
LightLaneSimulation.MAGNET  = 'magnet';
LightLaneSimulation.SHIELD  = 'shield';
LightLaneSimulation.BOOTS   = 'boots';
LightLaneSimulation.FLIGHT  = 'flight';
// The gallery's item of each kind of element (gameplay § 14), and of the Sentinel and the runner.
LightLaneSimulation.GALLERY_KINDS    = Object.freeze({
    [LightLaneEntity.HURDLE]:  'hurdle',
    [LightLaneEntity.GATE]:    'gate',
    [LightLaneEntity.BLOCK]:   'block',
    [LightLaneEntity.GAP]:     'gap',
    [LightLaneEntity.PROWLER]: 'bike',
    [LightLaneEntity.STALKER]: 'bike'
});
// A bike with its trail (TRAIL_TIER on) is an item of its own.
LightLaneSimulation.GALLERY_BIKE       = 'bike';
LightLaneSimulation.GALLERY_BIKE_TRAIL = 'bikeTrail';
LightLaneSimulation.GALLERY_SENTINEL = 'sentinel';
LightLaneSimulation.GALLERY_RUNNER   = 'runner';
// The saved run (plan step 12c): its format, raised only when what is saved changes (a save of another format is dropped
// without a word); its plain fields (LightLaneSaveFields), those copyFrom copies, its objects apart.
LightLaneSimulation.SAVE_FORMAT = 1;
LightLaneSimulation.SAVED       = Object.freeze(['state', 'newRun', 'accumulator', 'countdown', 'runTime', 'z', 'distance', 'tier', 'speed',
    'rampFrom', 'rampTime', 'death', 'dyingTime', 'fallSpeed', 'fallForward', 'shield', 'fixedSpeed', 'shieldDeaths', 'stumbled', 'passed',
    'sentinelSeen', 'invulnerable']);
