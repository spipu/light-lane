/**
 * The score of the run under way (gameplay § 12): 1 point a metre (× 2 under the double score), the coins' points,
 * the coins picked up (a coin counts twice under the double score, user decision); the distance points kept as a float,
 * shown rounded down.
 */
class LightLaneRunScore {
    constructor() {
        this._distancePoints = 0;
        this._coinPoints     = 0;
        this._coins          = 0;
    }

    reset() {
        this._distancePoints = 0;
        this._coinPoints     = 0;
        this._coins          = 0;

        return this;
    }

    /**
     * @param {number}  metres
     * @param {boolean} doubled - the double score is on
     */
    addDistance(metres, doubled) {
        this._distancePoints += (metres * ((doubled) ? LightLaneTuning.SCORE_DOUBLE : 1));

        return this;
    }

    /**
     * @param {int}     points  - the coin's value
     * @param {boolean} doubled - the double score is on
     */
    addCoin(points, doubled) {
        const factor = ((doubled) ? LightLaneTuning.SCORE_DOUBLE : 1);
        this._coins      += factor;
        this._coinPoints += (points * factor);

        return this;
    }

    /**
     * @param {LightLaneRunScore} other
     * @returns {LightLaneRunScore} this, a copy of other (the robot)
     */
    copyFrom(other) {
        this._distancePoints = other._distancePoints;
        this._coinPoints     = other._coinPoints;
        this._coins          = other._coins;

        return this;
    }

    /**
     * @returns {object} its saved state (step 12c)
     */
    writeState() {
        return LightLaneSaveFields.write(this, LightLaneRunScore.SAVED);
    }

    /**
     * @param {object} state - as writeState() wrote it
     * @returns {LightLaneRunScore} this
     */
    readState(state) {
        LightLaneSaveFields.read(this, LightLaneRunScore.SAVED, state);

        return this;
    }

    /**
     * @returns {int} the score shown
     */
    getScore() {
        return Math.floor(this._distancePoints + this._coinPoints);
    }

    getCoins() {
        return this._coins;
    }
}

// The saved fields (LightLaneSaveFields): those copyFrom copies.
LightLaneRunScore.SAVED = Object.freeze(['distancePoints', 'coinPoints', 'coins']);
