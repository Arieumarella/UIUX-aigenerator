// Runtime input guards for request bodies. `c.req.json<T>()` only casts, it does not validate,
// so handlers must read fields through these helpers instead of assuming the declared type.
export const isStr = (v) => typeof v === 'string';
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const isStrArray = (v) => Array.isArray(v) && v.every(isStr);
/** Trimmed string, or '' for any non-string input. */
export const str = (v) => (typeof v === 'string' ? v.trim() : '');
/** Trimmed string only when the field is present and a string; undefined otherwise. */
export const optStr = (v) => (typeof v === 'string' ? v.trim() : undefined);
/** JSON text field: returns serialized string when the field is a non-empty string holding valid JSON. */
export function jsonField(v) {
    if (typeof v !== 'string')
        return { ok: false };
    try {
        JSON.parse(v);
        return { ok: true, value: v };
    }
    catch {
        return { ok: false };
    }
}
