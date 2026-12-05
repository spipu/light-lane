/**
 * The saved run's plain fields (Continue): each class lists them in its SAVED (its copyFrom's fields, no underscore) and
 * writes its objects itself. Values kept as they are, Infinity and null included (IndexedDB clones, no JSON); a save
 * allocates, so it is made on a pause, never in a step.
 */
class LightLaneSaveFields {
    /**
     * @param {object}   source - an instance, its fields named '_' + name
     * @param {string[]} names
     * @param {object}   out    - written in place
     * @returns {object} out
     */
    static write(source, names, out = {}) {
        for (const name of names) {
            out[name] = source['_' + name];
        }

        return out;
    }

    /**
     * @param {object}   target - an instance, its fields named '_' + name
     * @param {string[]} names
     * @param {object}   state  - as write() wrote it
     */
    static read(target, names, state) {
        for (const name of names) {
            target['_' + name] = state[name];
        }
    }

    /**
     * @param {object[]} records - plain records (sections, passes, flights)
     * @returns {object[]} new copies, field by field
     */
    static records(records) {
        return records.map((record) => Object.assign({}, record));
    }
}
