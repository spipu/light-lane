/**
 * The saved run's plain fields (plan step 12c, Continue): each class of the simulation names the fields it saves (its
 * SAVED list, the same fields its copyFrom copies, without the underscore) and writes them into a plain object, read
 * back the same way; its objects (boxes, records, other classes) are written by the class itself. The values are kept as
 * they are (Infinity and null included): IndexedDB keeps the object by structured clone, not JSON. A save allocates: it is
 * made on a pause, never in a step.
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
